const { chromium } = require('/Users/kmsitcomputer/KMSIT-Server/apps/nka-dms/node_modules/playwright');
const base='https://nkadms.kmsit.localhost';
const product={id:'prod-1',sku:'MOCK-001',name:'Mock Product',pcsPerCarton:24,isActive:true};
const supplier={id:'sup-1',code:'MOCK-SUP',name:'Supplier Mock',phone:null,isActive:true};
const request={id:'req-1',requestNumber:'DR-MOCK-1',branchId:'branch-1',status:'pending',createdAt:'2026-12-10T03:00:00Z',items:[{productId:product.id,qtyPcs:51,sku:product.sku,name:product.name}]};
const shipment={id:'ship-1',shipmentNumber:'DS-MOCK-1',requestNumber:request.requestNumber,branchId:'branch-1',branchCode:'TST1',status:'dispatched',dispatchedAt:'2026-12-10T04:00:00Z',items:request.items};
const state={suppliers:[],receipts:[],requests:[],shipments:[],writes:[]};
function envelope(data,status=200){return {status,contentType:'application/json',body:JSON.stringify({data,meta:null,error:null})}}
async function attachMocks(context,role){
 await context.addInitScript(()=>localStorage.setItem('nka_token','mock-token'));
 await context.route('**/api/v1/**',async route=>{
  const req=route.request(), url=new URL(req.url()), path=url.pathname.replace('/api/v1',''), method=req.method();
  let data=[];
  if(path==='/auth/me') data={id:'user-1',userId:'user-1',email:`${role.toLowerCase()}@mock.local`,fullName:'Uji Mock',roleCode:role,branchId:role==='CENTRAL'?null:'branch-1',branchCode:role==='CENTRAL'?'PST':'TST1',branchName:role==='CENTRAL'?'Pusat':'Cabang Uji',permissions:[]};
  else if(path==='/auth/contexts') data=[];
  else if(path==='/products') data=[product];
  else if(path==='/branches') data=[{id:'branch-1',code:'TST1',name:'Cabang Uji',isActive:true}];
  else if(path==='/suppliers'&&method==='GET') data=state.suppliers;
  else if(path==='/suppliers'&&method==='POST'){const body=req.postDataJSON();state.writes.push({path,method,body});state.suppliers.push({...supplier,...body});data={id:supplier.id};return route.fulfill(envelope(data,201));}
  else if(path==='/goods-receipts'&&method==='GET') data=state.receipts;
  else if(path==='/goods-receipts'&&method==='POST'){const body=req.postDataJSON();state.writes.push({path,method,body});state.receipts.push({id:'gr-1',receiptNumber:'GR-MOCK-1',status:'draft',receivedAt:'2026-12-10T05:00:00Z',branchId:'branch-1',branchCode:'TST1',supplierId:supplier.id,supplierName:supplier.name,items:body.items.map(i=>({...i,sku:product.sku,name:product.name}))});return route.fulfill(envelope({id:'gr-1',receiptNumber:'GR-MOCK-1'},201));}
  else if(path==='/goods-receipts/gr-1/confirm'&&method==='POST'){state.writes.push({path,method,body:{}});state.receipts[0].status='confirmed';data={status:'confirmed'};}
  else if(path==='/distribution/requests'&&method==='GET') data=state.requests;
  else if(path==='/distribution/requests'&&method==='POST'){const body=req.postDataJSON();state.writes.push({path,method,body});state.requests=[{...request,...body,items:body.items.map(i=>({...i,sku:product.sku,name:product.name}))}];return route.fulfill(envelope({id:request.id,requestNumber:request.requestNumber},201));}
  else if(path==='/distribution/shipments'&&method==='GET') data=state.shipments;
  else if(path==='/distribution/shipments/dispatch'&&method==='POST'){const body=req.postDataJSON();state.writes.push({path,method,body});state.shipments=[{...shipment,items:state.requests[0].items}];state.requests[0].status='dispatched';data={shipmentNumber:shipment.shipmentNumber};return route.fulfill(envelope(data,201));}
  else if(path==='/distribution/shipments/ship-1/receive'&&method==='POST'){state.writes.push({path,method,body:{}});state.shipments[0].status='received';data={status:'received'};}
  else if(path==='/dashboard/branch') data={};
  else if(path==='/dashboard/admin') data={};
  else if(path==='/dashboard/central') data={};
  else if(path.startsWith('/files/')) return route.fulfill({status:404,body:''});
  await route.fulfill(envelope(data));
 });
}
(async()=>{
 const browser=await chromium.launch({headless:true});const errors=[];
 const branchCtx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1365,height:900}});await attachMocks(branchCtx,'BRANCH_ADMIN');let page=await branchCtx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/suppliers',{waitUntil:'networkidle'});
 await page.getByLabel('Kode supplier').fill('MOCK-SUP');await page.getByLabel('Nama supplier').fill('Supplier Mock');await page.getByRole('button',{name:'Tambah supplier'}).click();await page.getByText('Supplier berhasil ditambahkan.').waitFor();
 await page.locator('select').nth(0).selectOption('sup-1');await page.locator('select').nth(1).selectOption('prod-1');await page.getByLabel('Karton',{exact:true}).fill('2');await page.getByLabel('PCS',{exact:true}).fill('3');await page.getByRole('button',{name:'Catat draft penerimaan'}).click();await page.getByText('Penerimaan GR-MOCK-1 dicatat sebagai draft. Periksa rincian barang sebelum konfirmasi.').waitFor();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Konfirmasi barang diterima'}).click();await page.getByText('Penerimaan GR-MOCK-1 dikonfirmasi; saldo stok diperbarui.').waitFor();
 const receiving={supplierPost:state.writes.find(x=>x.path==='/suppliers').body,receiptPost:state.writes.find(x=>x.path==='/goods-receipts').body,receiptConfirmed:state.receipts[0].status};
 await page.goto(base+'/distribution',{waitUntil:'networkidle'}); await page.locator('select').first().selectOption('prod-1'); await page.getByLabel('Jumlah dibutuhkan (PCS)').fill('25'); await page.getByRole('button',{name:'Ajukan permintaan'}).click(); await page.getByText(/berhasil dikirim ke Pusat/).waitFor();
 const branchRequest=state.writes.find(x=>x.path==='/distribution/requests').body;
 const centralCtx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1365,height:900}});await attachMocks(centralCtx,'CENTRAL');let central=await centralCtx.newPage();central.on('pageerror',e=>errors.push(e.message));await central.goto(base+'/distribution',{waitUntil:'networkidle'});await central.getByRole('button',{name:'Dispatch'}).waitFor();central.once('dialog',d=>d.accept());await central.getByRole('button',{name:'Dispatch'}).click();await central.getByText(/dikirim dengan SKU dan jumlah/).waitFor();
 const dispatch=state.writes.find(x=>x.path==='/distribution/shipments/dispatch').body;
 const receiveCtx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1365,height:900}});await attachMocks(receiveCtx,'BRANCH_ADMIN');let receiver=await receiveCtx.newPage();receiver.on('pageerror',e=>errors.push(e.message));await receiver.goto(base+'/distribution',{waitUntil:'networkidle'});await receiver.getByRole('button',{name:'Terima barang'}).waitFor();receiver.once('dialog',d=>d.accept());await receiver.getByRole('button',{name:'Terima barang'}).click();await receiver.getByText(/diterima dan saldo Cabang diperbarui/).waitFor();
 const receiveWrite=state.writes.find(x=>x.path==='/distribution/shipments/ship-1/receive');
 const result={test:'mock API UI workflow; no DEV mutations',receiving,distributionRequest:branchRequest,dispatch,receive:receiveWrite?.path,uiErrors:errors,pass:errors.length===0&&receiving.receiptPost.items[0].qtyPcs===51&&branchRequest.items[0].qtyPcs===25&&dispatch.items[0].qtyPcs===25&&receiving.receiptConfirmed==='confirmed'&&!!receiveWrite};
 console.log(JSON.stringify(result,null,2));await browser.close();if(!result.pass)process.exit(1);
})().catch(e=>{console.error(e.stack||e);process.exit(1)});
