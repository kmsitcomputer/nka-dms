#!/usr/bin/env python3
"""Backport MapLibre's iOS nil-log-event crash fix for RN 0.76 / MLRN 10.4.2."""

from pathlib import Path

source = Path(__file__).resolve().parents[1] / "node_modules/@maplibre/maplibre-react-native/ios/MLRN/MLRNLogging.m"
if not source.is_file():
    # A clean install may not have mobile dependencies yet.
    raise SystemExit(0)

text = source.read_text()
# MapLibre Native 6.31.0 on the iOS 26.5 x86_64 simulator crashes in
# OnlineFileSource while formatting a warning. Error threshold still reproduced
# the native crash, while None rendered vector tiles and kept the app alive.
warning = "[self.loggingConfiguration setLoggingLevel:MLNLoggingLevelWarning];"
error_level = "[self.loggingConfiguration setLoggingLevel:MLNLoggingLevelError];"
none_level = "// Prevent MapLibre Native 6.31.0 OnlineFileSource warning-format SIGSEGV.\n    [self.loggingConfiguration setLoggingLevel:MLNLoggingLevelNone];"
if none_level not in text:
    if warning in text:
        text = text.replace(warning, none_level, 1)
    elif error_level in text:
        text = text.replace(error_level, none_level, 1)
old = '''  NSMutableDictionary *body =
      [@{@"level" : level, @"message" : message, @"filePath" : filePath, @"line" : @(line)}
          mutableCopy];'''
new = '''  // MapLibre Native can invoke its logging callback with nil strings. NSDictionary
  // literals reject nil and crash on the OnlineFileSource thread; normalize them
  // before crossing the React Native event boundary (upstream fix #1730).
  NSMutableDictionary *body =
      [@{@"level" : level ?: @"unknown",
         @"message" : message ?: @"",
         @"filePath" : filePath ?: @"",
         @"line" : @(line)} mutableCopy];'''
if new not in text:
    if old not in text:
        raise SystemExit("MapLibre 10.4.2 logging source changed; refusing an unsafe patch")
    text = text.replace(old, new)
source.write_text(text)
