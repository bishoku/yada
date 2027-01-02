import fs from 'node:fs';
import JSZip from 'jszip';
import { build } from 'esbuild';
import { extractPngMetadata } from 'yada-preview';

// Authoritative scene data. PNGs are rendered with the actual YADA canvas via
// scripts/showcase-assets.html, then checked against these downloadable projects.
const output = new URL('../public/showcase/', import.meta.url);
fs.mkdirSync(output, { recursive: true });
const colors = { indigo:'#5046e5', amber:'#b96816', green:'#00866b', red:'#c43c56' };
function scene() { return { schemaVersion:2, logicalData:{schemaVersion:2,nodes:[],edges:[],sequences:[]},visualData:{canvas:{defaultDisplayMode:'card',zoom:1,pan:{x:0,y:0},gridVisible:true},layoutNodes:{},layoutEdges:{},timelines:{},annotations:{}} }; }
function node(d,id,name,type,x,y,theme='indigo',icon) {
 d.logicalData.nodes.push({id,name,type});
 d.visualData.layoutNodes[id]={id,x,y,width:150,height:112,displayMode:'card',theme:colors[theme],customStyles:{borderRadius:12,...(icon?{productIcon:icon,productIconColored:true}:{})}};
}
function step(d,id,sourceId,targetId,label,number,{color='indigo',duration=1300,async=false,roundTrip=false,delay=0,source='right:50',target='left:50',process,at}={}) {
 const edgeId=`edge-${id}`;
 d.logicalData.edges.push({id:edgeId,sourceId,targetId,protocol:label,description:label,isAsync:async});
 d.logicalData.sequences.push({id,edgeId,stepNumber:number,isAsync:async,isRoundTrip:roundTrip});
 d.visualData.layoutEdges[edgeId]={id:edgeId,sourceHandle:source,targetHandle:target,color:colors[color],connectionType:'bezier',arrowEnd:'open',showArrow:true,strokeWidth:2,lineStyle:async?'dashed':'solid',particleType:async?'envelope':'dot'};
 d.visualData.timelines[id]={sequenceId:id,duration,delay,...(at !== undefined ? {absoluteDelay:true,delay:at} : {}),...(roundTrip?{animationMode:'roundTrip'}:{}),...(process?{internalProcess:{text:process,duration:1800}}:{})};
}
function note(d,id,header,body,x,y,color='indigo',start=0,end=99999,always=true) {
 d.visualData.annotations ??= {};
 d.visualData.layoutNodes[id]={id,x,y,width:300,height:125};
 d.visualData.annotations[id]={id,header,body,style:{backgroundColor:'#ffffff',borderColor:colors[color],textColor:'#334155',fontFamily:'Plus Jakarta Sans',fontSize:13,borderRadius:10,opacity:1},startTime:start,endTime:end,alwaysVisible:always};
}
const checkout=extractPngMetadata(fs.readFileSync(new URL('../src/features/onboarding/checkout.png',import.meta.url)));
// Make the independent history request complete before projection starts.
// absoluteDelay schedules that separate client request from the diagram origin,
// rather than waiting for the projection's global step barrier.
checkout.visualData.timelines.step4.delay = 4000;
checkout.visualData.timelines.step6.absoluteDelay = true;
checkout.visualData.timelines.step6.delay = 4300;
const saga=scene();
node(saga,'client','Shopper','client',0,185,'indigo','chrome');
node(saga,'saga','Order saga','server',300,185,'indigo','spring');
node(saga,'stock','Inventory','server',640,40,'green','go');
node(saga,'payment','Payments','server',640,330,'red','nodejs');
step(saga,'place','client','saga','Place order',1);
step(saga,'reserve','saga','stock','Reserve stock',2,{color:'green',roundTrip:true,source:'right:25',process:'Stock reserved'});
step(saga,'authorize','saga','payment','Authorize payment',3,{color:'red',source:'right:75',delay:3100});
step(saga,'declined','payment','saga','Payment declined',4,{color:'red',source:'left:75',target:'right:90'});
step(saga,'release','saga','stock','Release stock',5,{color:'amber',roundTrip:true,source:'top:50',target:'top:50',process:'Reservation released'});
step(saga,'failed','saga','client','Order rejected',6,{color:'red',source:'bottom:50',target:'bottom:50',delay:3100});
note(saga,'note-failure','Compensation','Payment fails after stock is reserved.\nRelease stock before rejecting the order.',15,5,'red');
note(saga,'note-release','Business action','Release stock explicitly.\nNo distributed database rollback.',295,495,'amber',7000,11400,false);
saga.visualData.layoutEdges['edge-authorize'].labelPosition=72;
saga.visualData.layoutEdges['edge-declined'].labelPosition=70;
const bff=scene();
node(bff,'mobile','Mobile app','client',0,190,'indigo','android');
node(bff,'bff','Mobile BFF','gateway',310,190,'indigo','graphql');
node(bff,'profile','Profile','server',660,20,'green','go');
node(bff,'catalog','Catalog','server',660,360,'amber','nodejs');
step(bff,'request','mobile','bff','Get home feed',1,{roundTrip:true,process:'Prepare downstream calls'});
step(bff,'profile-call','bff','profile','Fetch profile',2,{roundTrip:true,color:'green',duration:1800,source:'right:25',process:'Profile response ready'});
step(bff,'catalog-call','bff','catalog','Fetch products',2,{roundTrip:true,color:'amber',duration:2800,source:'right:75',process:'Product response ready'});
note(bff,'note-parallel','Two calls, one response','Profile and catalog calls start together.\nThe BFF waits for both before returning.',10,5);
note(bff,'note-boundary','Example scope','Both services succeed in this walkthrough.\nTimeouts and partial results are separate policies.',295,515,'green');

const cache=scene();
node(cache,'client','Shopper','client',0,200,'indigo','chrome');
node(cache,'api','Product API','server',310,200,'indigo','go');
node(cache,'cache','Redis cache','cache',660,25,'green','redis');
node(cache,'db','Product DB','database',660,390,'amber','postgresql');
step(cache,'miss-request','client','api','Get product · miss',1,{roundTrip:true,source:'right:25',target:'left:25'});
step(cache,'cache-miss','api','cache','Lookup · miss',2,{roundTrip:true,color:'green',source:'right:25',process:'No cached value'});
step(cache,'database-read','api','db','Load product',3,{roundTrip:true,color:'amber',source:'right:75',process:'Read product row'});
step(cache,'cache-fill','api','cache','Populate cache',4,{color:'green',source:'top:50',target:'top:50'});
step(cache,'hit-request','client','api','Get product · hit',5,{roundTrip:true,source:'right:75',target:'left:75'});
step(cache,'cache-hit','api','cache','Lookup · hit',6,{roundTrip:true,color:'green',source:'right:50',target:'bottom:50',process:'Cached product found'});
cache.visualData.layoutEdges['edge-cache-miss'].labelPosition=72;
cache.visualData.layoutEdges['edge-cache-hit'].labelPosition=25;
cache.visualData.layoutEdges['edge-miss-request'].labelPosition=35;
cache.visualData.layoutEdges['edge-hit-request'].labelPosition=45;
note(cache,'cache-note','Two requests','First: cache miss, read DB, fill cache.\nSecond: cache hit, no DB call.',10,5,'green');

const retry=scene();
node(retry,'producer','Producer','server',0,200,'indigo','nodejs');
node(retry,'queue','Job queue','queue',320,200,'amber','rabbitmq');
node(retry,'worker','Worker','server',660,200,'red','go');
node(retry,'dlq','Dead-letter queue','queue',660,440,'red','rabbitmq');
retry.visualData.layoutNodes.dlq.width=190;
step(retry,'publish','producer','queue','Publish job',1,{async:true,at:0,duration:1100});
step(retry,'attempt-1','queue','worker','Deliver job',2,{async:true,color:'amber',source:'right:25',target:'left:25',at:1100,duration:1200});
step(retry,'reject-1','worker','queue','Reject delivery',3,{color:'red',source:'left:75',target:'right:75',at:2300,duration:900});
function repeatStep(d,id,edgeId,number,at,duration){
 d.logicalData.sequences.push({id,edgeId,stepNumber:number,isAsync:d.logicalData.edges.find(edge=>edge.id===edgeId).isAsync});
 d.visualData.timelines[id]={sequenceId:id,absoluteDelay:true,delay:at,duration};
}
repeatStep(retry,'attempt-2','edge-attempt-1',4,4600,1200);
repeatStep(retry,'reject-2','edge-reject-1',5,5800,900);
repeatStep(retry,'attempt-3','edge-attempt-1',6,8700,1200);
repeatStep(retry,'reject-3','edge-reject-1',7,9900,900);
step(retry,'dead-letter','queue','dlq','Move after 3 failures',8,{async:true,color:'red',source:'bottom:50',target:'left:50',at:10800,duration:1200});
note(retry,'retry-note','Bounded retries','Try up to three times.\nWait between failed deliveries.',15,10,'amber');
note(retry,'dlq-note','Inspect and recover','The failed job moves to the DLQ.\nIt is not discarded or auto-replayed.',15,445,'red');

const outbox=scene();
node(outbox,'shopper','Shopper','client',0,210,'indigo','chrome');
node(outbox,'orders','Orders','server',280,210,'indigo','spring');
node(outbox,'db','Orders + outbox','database',560,210,'amber','postgresql');
node(outbox,'relay','Polling relay','server',850,210,'amber','go');
node(outbox,'broker','Event broker','queue',850,475,'green','kafka');
node(outbox,'consumer','Consumer','server',560,475,'green','nodejs');
step(outbox,'order-request','shopper','orders','Place order',1,{at:0,duration:1000});
step(outbox,'commit','orders','db','Commit order + event',2,{roundTrip:true,color:'amber',at:1000,duration:1400,process:'One local DB transaction'});
step(outbox,'accepted','orders','shopper','Order accepted',3,{source:'bottom:50',target:'bottom:50',at:4200,duration:1000});
step(outbox,'relay-read','relay','db','Read pending events',4,{roundTrip:true,color:'amber',source:'left:25',target:'right:25',at:5600,duration:1200,process:'Select unpublished rows'});
step(outbox,'event-publish','relay','broker','Publish event',5,{async:true,color:'green',source:'bottom:50',target:'top:50',at:8600,duration:1200});
step(outbox,'mark-published','relay','db','Mark published',6,{color:'amber',source:'left:75',target:'right:75',at:9800,duration:1000});
step(outbox,'consume','broker','consumer','Deliver event',7,{async:true,color:'green',source:'left:50',target:'right:50',at:10000,duration:1200});
note(outbox,'atomic-note','Atomic local write','Orders and the outbox row commit\nin the same PostgreSQL transaction.',25,10,'amber');
note(outbox,'dedupe-note','Delivery can repeat','A polling relay publishes later.\nConsumers deduplicate event IDs.',25,470,'green');

// Synthetic OTLP input, processed by the real YADA import adapter. Only the
// presentation layout is curated; measured offsets and durations are retained.
const epoch=1700000000000000000n;
const nano=ms=>(epoch+BigInt(ms)*1000000n).toString();
const traceId='11111111111111111111111111111111';
const span=(id,parent,name,start,end,attributes=[],kind=2)=>({traceId,spanId:id,parentSpanId:parent,name,kind,startTimeUnixNano:nano(start),endTimeUnixNano:nano(end),attributes});
const attr=(key,value)=>({key,value:{stringValue:value}});
const resource=(name,spans)=>({resource:{attributes:[attr('service.name',name)]},scopeSpans:[{scope:{name:'yada-showcase-synthetic'},spans}]});
const rawTrace={resourceSpans:[
 resource('API Gateway',[span('0000000000000001','','POST /checkout',0,7000)]),
 resource('Inventory API',[
  span('0000000000000002','0000000000000001','Reserve inventory',1000,3800),
  span('0000000000000004','0000000000000002','SELECT stock',1400,3000,[attr('db.system','postgresql'),attr('peer.service','Stock DB')],3),
 ]),
 resource('Payment API',[span('0000000000000003','0000000000000001','Authorize payment',1000,7000)]),
]};
fs.writeFileSync(new URL('trace-source.json',output),JSON.stringify(rawTrace,null,2)+'\n');
const bundle=await build({entryPoints:[new URL('../src/adapters/tempoAdapter.ts',import.meta.url).pathname],bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent'});
const {tempoAdapter}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const imported=await tempoAdapter.parse(JSON.stringify(rawTrace),{timing:'measured',detail:'infrastructure',display:'card'});
const trace={schemaVersion:2,logicalData:imported.logicalData,visualData:imported.visualData};
const tracePositions={
 'API Gateway':{x:0,y:210,theme:'indigo',icon:'nginx'},
 'Inventory API':{x:330,y:25,theme:'green',icon:'go'},
 'Payment API':{x:330,y:430,theme:'amber',icon:'nodejs'},
 'Stock DB':{x:680,y:25,theme:'green',icon:'postgresql'},
};
for(const item of trace.logicalData.nodes){
 const position=tracePositions[item.name];
 trace.visualData.layoutNodes[item.id]={id:item.id,x:position.x,y:position.y,width:150,height:112,theme:colors[position.theme],displayMode:'card',customStyles:{productIcon:position.icon,productIconColored:true,borderRadius:12}};
}
for(const item of trace.logicalData.sequences){
 const edge=trace.logicalData.edges.find(edge=>edge.id===item.edgeId);
 const id=edge.description.includes('Reserve')?'trace-inventory':edge.description.includes('Authorize')?'trace-payment':'trace-db';
 const timing=trace.visualData.timelines[item.id];delete trace.visualData.timelines[item.id];item.id=id;timing.sequenceId=id;trace.visualData.timelines[id]=timing;
 edge.protocol=edge.description;
 const target=trace.logicalData.nodes.find(node=>node.id===edge.targetId);
 trace.visualData.layoutEdges[edge.id]={id:edge.id,sourceHandle:'right:50',targetHandle:'left:50',color:colors[target.name==='Payment API'?'amber':'green'],connectionType:'bezier',strokeWidth:2,arrowEnd:'open',particleType:'dot'};
}
note(trace,'trace-note','Synthetic OpenTelemetry trace','Imported from the downloadable OTLP JSON.\nOffsets and durations come from its spans.',330,220);
note(trace,'trace-scope','Timing, not a latency prediction','Both calls start at 1 s; payment ends at 7 s.\nReturn-path animation is illustrative.',640,430,'amber');

const projects=[['checkout',checkout,'Checkout and the delayed read model'],['saga',saga,'SAGA payment failure and compensation'],['bff',bff,'BFF parallel calls'],['cache',cache,'Cache-aside miss and hit'],['retry',retry,'Retry and dead-letter queue'],['outbox',outbox,'Transactional outbox with a polling relay'],['trace',trace,'Synthetic OpenTelemetry checkout trace']];
for(const [id,data,name] of projects) {
 for (const edge of data.logicalData.edges) {
  const visual=data.visualData.layoutEdges[edge.id];
  for (const [nodeId,handleId] of [[edge.sourceId,visual.sourceHandle],[edge.targetId,visual.targetHandle]]) {
   const layout=data.visualData.layoutNodes[nodeId];
   layout.handles ??= ['top','right','bottom','left'].map(side=>({id:`${side}:50`,side,offset:50}));
   if (!layout.handles.some(handle=>handle.id===handleId)) { const [side,offset]=handleId.split(':'); layout.handles.push({id:handleId,side,offset:Number(offset)}); }
  }
 }
 fs.writeFileSync(new URL(`${id}.json`,output),JSON.stringify(data,null,2)+'\n');
 const zip=new JSZip();
 zip.file('workspace.json',JSON.stringify({name,description:'YADA architecture showcase example',path:`virtual://showcase/${id}`,lastModified:'2026-10-28T00:00:00.000Z'}));
 zip.file('diagram.json',JSON.stringify(data));
 fs.writeFileSync(new URL(`${id}.dproj`,output),await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}));
}
console.log('Created seven showcase projects. Render PNGs at /scripts/showcase-assets.html.');
