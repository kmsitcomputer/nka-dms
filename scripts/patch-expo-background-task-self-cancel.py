#!/usr/bin/env python3
"""Backport Expo's upstream headless-worker cancellation fix to SDK 52.

expo-background-task 0.1.5 registers its task consumer when the headless JS
runtime starts. didRegister() calls registerTask(), whose default scheduler
path cancels the unique work before enqueuing another request if the scheduler
mistakes a completed predecessor for the current work. WorkManager returns a
unique-work chain with no stable ordering. Select its RUNNING/ENQUEUED entry
before falling back to a completed one; runTasks() appends the next cycle.
"""

import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
package = root / "node_modules/expo-background-task/package.json"
source = root / "node_modules/expo-background-task/android/src/main/java/expo/modules/backgroundtask/BackgroundTaskScheduler.kt"
gradle = root / "node_modules/expo-background-task/android/build.gradle"
tests = root / "node_modules/expo-background-task/android/src/test/java/expo/modules/backgroundtask/SelectCurrentWorkInfoTest.kt"

if not package.is_file() or not source.is_file():
    # Web-only or clean installs without mobile dependencies need no patch.
    raise SystemExit(0)

version = json.loads(package.read_text()).get("version")
if version != "0.1.5":
    raise SystemExit(f"Expected expo-background-task 0.1.5, found {version}; refusing patch")

text = source.read_text()
# Undo the conservative first iteration of this patch if present; it used the
# upstream getWorkerInfo() query, whose firstOrNull() ordering is the actual bug.
early_attempt = '''    if (numberOfRegisteredTasksOfThisType == 1) {
      runBlocking {
        // A headless cold start registers consumers while the scheduled
        // BackgroundTaskWork is already RUNNING. Replacing the unique work
        // here cancels that same worker before its JS callback can complete.
        // Keep pending/running work; runTasks() appends its next cycle later.
        if (!isWorkerRunning(context)) {
          scheduleWorker(context, context.packageName)
        }
      }
    }'''
old_register = '''    if (numberOfRegisteredTasksOfThisType == 1) {
      runBlocking {
        scheduleWorker(context, context.packageName)
      }
    }'''
safe_register = '''    if (numberOfRegisteredTasksOfThisType == 1) {
      runBlocking {
        // A headless cold start registers consumers while the scheduled
        // BackgroundTaskWork is already RUNNING. Do not replace that worker;
        // otherwise it cancels itself before its JS callback can complete.
        if (!isWorkerRunning(context)) {
          scheduleWorker(context, context.packageName)
        }
      }
    }'''
if early_attempt in text:
    text = text.replace(early_attempt, safe_register, 1)
elif old_register in text:
    text = text.replace(old_register, safe_register, 1)

old_query = "      return workInfos.firstOrNull()"
new_query = "      return selectCurrentWorkInfo(workInfos)"
if new_query not in text:
    if old_query not in text:
        raise SystemExit("Expo BackgroundTask query changed; refusing an unsafe patch")
    text = text.replace(old_query, new_query, 1)

old_running_check = '''    return workInfo?.state == WorkInfo.State.RUNNING ||
      workInfo?.state == WorkInfo.State.ENQUEUED'''
new_running_check = '''    return !shouldScheduleWorkerOnRegister(workInfo)'''
if new_running_check not in text:
    if old_running_check not in text:
        raise SystemExit("Expo BackgroundTask worker-state check changed; refusing an unsafe patch")
    text = text.replace(old_running_check, new_running_check, 1)

anchor = "  /**\n   * Helper function for calling functions returning an Operation\n   */"
selector = '''  /**
   * Chaining runs with ExistingWorkPolicy.APPEND keeps finished runs in the
   * unique work, and WorkManager returns them in no fixed order. Prefer the
   * live run so headless task re-registration does not replace/cancel it.
   */
  internal fun selectCurrentWorkInfo(workInfos: List<WorkInfo>): WorkInfo? =
    workInfos.firstOrNull { it.state == WorkInfo.State.RUNNING || it.state == WorkInfo.State.ENQUEUED }
      ?: workInfos.firstOrNull()
'''
if "internal fun selectCurrentWorkInfo(" not in text:
    if anchor not in text:
        raise SystemExit("Expo BackgroundTask insertion point changed; refusing an unsafe patch")
    text = text.replace(anchor, selector + anchor, 1)

registration_guard = '''  /**
   * Do not replace the unique work chain when a headless launch is already
   * executing its worker. Registration should schedule only when no live job
   * exists; a completed predecessor can still be present in the chain.
   */
  internal fun shouldScheduleWorkerOnRegister(workInfo: WorkInfo?): Boolean =
    workInfo?.state != WorkInfo.State.RUNNING && workInfo?.state != WorkInfo.State.ENQUEUED

'''
if "internal fun shouldScheduleWorkerOnRegister(" not in text:
    if anchor not in text:
        raise SystemExit("Expo BackgroundTask insertion point changed; refusing worker guard patch")
    text = text.replace(anchor, registration_guard + anchor, 1)
source.write_text(text)

gradle_text = gradle.read_text()
junit_line = "  testImplementation 'junit:junit:4.13.2'"
if junit_line not in gradle_text:
    react_line = "  implementation 'com.facebook.react:react-android'"
    if react_line not in gradle_text:
        raise SystemExit("Expo BackgroundTask Gradle dependencies changed; refusing test setup patch")
    gradle.write_text(gradle_text.replace(react_line, react_line + "\n" + junit_line, 1))

tests.parent.mkdir(parents=True, exist_ok=True)
test_source = '''package expo.modules.backgroundtask

import androidx.work.WorkInfo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.UUID

class SelectCurrentWorkInfoTest {
  private fun workInfo(state: WorkInfo.State) = WorkInfo(UUID.randomUUID(), state, emptySet())

  @Test
  fun prefersRunningWorkerOverSucceededPredecessor() {
    val running = workInfo(WorkInfo.State.RUNNING)
    assertEquals(running, BackgroundTaskScheduler.selectCurrentWorkInfo(listOf(workInfo(WorkInfo.State.SUCCEEDED), running)))
  }

  @Test
  fun prefersEnqueuedWorkerOverSucceededPredecessor() {
    val enqueued = workInfo(WorkInfo.State.ENQUEUED)
    assertEquals(enqueued, BackgroundTaskScheduler.selectCurrentWorkInfo(listOf(workInfo(WorkInfo.State.SUCCEEDED), enqueued)))
  }

  @Test
  fun fallsBackToFirstEntryWhenNoWorkerIsLive() {
    val succeeded = workInfo(WorkInfo.State.SUCCEEDED)
    assertEquals(succeeded, BackgroundTaskScheduler.selectCurrentWorkInfo(listOf(succeeded)))
  }

  @Test
  fun returnsNullWhenNoWorkIsRegistered() {
    assertNull(BackgroundTaskScheduler.selectCurrentWorkInfo(emptyList()))
  }

  @Test
  fun doesNotReplaceRunningWorkerDuringHeadlessRegistration() {
    assertEquals(false, BackgroundTaskScheduler.shouldScheduleWorkerOnRegister(workInfo(WorkInfo.State.RUNNING)))
  }

  @Test
  fun doesNotReplaceEnqueuedWorkerDuringHeadlessRegistration() {
    assertEquals(false, BackgroundTaskScheduler.shouldScheduleWorkerOnRegister(workInfo(WorkInfo.State.ENQUEUED)))
  }

  @Test
  fun schedulesWhenNoLiveWorkerExists() {
    assertEquals(true, BackgroundTaskScheduler.shouldScheduleWorkerOnRegister(workInfo(WorkInfo.State.SUCCEEDED)))
    assertEquals(true, BackgroundTaskScheduler.shouldScheduleWorkerOnRegister(null))
  }
}
'''
# This generated JUnit file belongs to the patched dependency, so refresh it
# with the patch's exact test contract on every postinstall.
tests.write_text(test_source)
