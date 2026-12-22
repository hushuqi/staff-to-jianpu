'use strict';
const test=require('node:test');
// Pair synthetic bars with the bundled example’s note positions. Do not load
// a browser profile, attach to an open score, or play audio.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const numbers={
 title:'练习',part:'单声部',transpose:0,anchor:'C4',label:'C',signature:0,
 meter:'4/4',beat:'q',bpm:80,
 bars:[
  {id:1,notes:'C4:q D4:q E4:q F4:q'},
  {id:2,notes:'G4:h G4:q R:q'},
  {id:3,notes:'A4:e G4:e F4:q E4:q D4:q'},
  {id:4,notes:'C4:w'}
 ]
};
const encoded=o=>Buffer.from(JSON.stringify(o)).toString('base64');
const links=JSON.parse(read('web/demo-links.json'));
const elements={
 seed:{textContent:encoded({projects:[]})},
 example:{textContent:encoded({initial:numbers,source:{data:'demo'},state:{links}})}
};
const focus={style:{}};
const document={
 documentElement:{outerHTML:''},querySelectorAll:()=>[],
 getElementById:id=>elements[id]??={
  dataset:{},classList:{toggle(){},remove(){}},querySelector:()=>id.startsWith('staff')?focus:null
 }
};
const noop=()=>{};
const env=vm.createContext({
 assert:require('node:assert/strict'),console,structuredClone,TextDecoder,atob,document,
 addEventListener:noop,noop,focus,numbers,markWritten:noop,showRef:noop,verifiedSource:noop
});
env.window=env;
for(const file of ['core','library','notation','expressions','edits','pairs','editor']){
 const name=file+'.js';
 vm.runInContext(read('web/'+name),env,{filename:name})
}
test('原稿保护、删音重录、分节高亮、撤销、版本和跨节表情', () => {
 vm.runInContext('('+runTests.toString()+')()',env);
});

function runTests(){
 let previews=0;
 stop=write=toast=highlight=panel=noop;
 tap=()=>previews++;
 updateSheet=selectLayouts;
 function setup(forward=false){
  const initial=normalize(forward?example.initial:numbers);
  P={initial,origin:'',conversion:forward?trialStaff:trialNumbers,source:forward?example.source:null,
     state:{score:clone(initial),links:forward?clone(example.state.links):{},flags:{},review:{}}};
  B=0;I=1;undo=[];redo=[];
  $('from').dataset.first=initial.bars[0].id;
  resetPairs();render()
 }

 // A deleted and re-entered D4 must regain its source partner and reset button.
 setup();
 const pristineNotes=j(P.initial);
 edit('delNote');edit('insert','before');
 assert.equal(firstPos().i,null);
 edit('digit',2);
 assert.equal(changes.length,0);
 assert.equal(firstPos().i,1);
 assert.equal(firstNote().p,'D4');
 assert.equal(previews,2);
 goHistory(true);assert.equal(firstPos().i,null);
 goHistory(false);assert.equal(firstPos().i,1);
 edit('digit',5);assert.equal(changes.length,1);
 edit('resetNote');assert.equal(note().p,'D4');
 assert.equal(j(P.initial),pristineNotes);
 P.state.mapping[0].notes[1]=null;render();assert.equal(firstPos().i,1);
 P.state.mapping.fill(null);render();assert.equal(firstPos().i,null);

 // The same original notehead must light up before and after splitting
 // the first bar, including a second split and an older truncated snapshot.
 setup(true);
 function box(i){
  I=i;paintRef(B,i,true);
  assert.match(focus.className,/headSpot/);
  return focus.style.cssText
 }
 const original=[0,1,2,3].map(box);
 assert.equal(new Set(original).size,4);
 I=1;splitMeasure();assert.equal(B,1);
 for(let i=0;i<3;i++)assert.equal(box(i),original[i+1]);
 I=1;splitMeasure();assert.equal(B,2);
 assert.equal(box(0),original[2]);
 goHistory(true);assert.equal(box(0),original[1]);
 P.state.links[1].heads=P.state.links[1].heads.slice(1);
 assert.equal(box(0),original[1]);
 resetPairs();render();assert.equal(P.state.links[1].heads.length,4);
 assert.equal(box(0),original[1]);
 assert.equal(example.state.links[0].heads.length,4);
 goHistory(true);assert.equal(box(1),original[1]);

 // A one-bar meter change survives deletion of the automatic return sign.
 setup();
 const meters=()=>stats.states.map(st=>st.meter).join(' ');
 changed(()=>setBarMeter(S(),0,'2/4',stats.states));
 assert.equal(meters(),'2/4 4/4 4/4 4/4');
 restructure(1,-1);assert.equal(meters(),'2/4 4/4 4/4');
 goHistory(true);assert.equal(meters(),'2/4 4/4 4/4 4/4');
 goHistory(false);assert.equal(meters(),'2/4 4/4 4/4');
 goHistory(true);
 changed(()=>setBarMeter(S(),2,'3/4',stats.states));
 restructure(1,-1);assert.equal(meters(),'2/4 3/4 4/4');

 // Reinstating a snapshot preserves its review. Ordinary edits invalidate it.
 setup();
 changed(()=>{note().p='A4';P.state.review={read:'checked'}},{restore:true});
 assert.equal(P.state.review.read,'checked');
 const steps=undo.length;
 changed(()=>{B=2;I=0},{restore:true});
 assert.equal(P.cursor.b,2);assert.equal(undo.length,steps);
 edit('digit',7);assert.equal(P.state.review.read,undefined);

 function phrase(length=4){
  setup();
  Object.assign(bar().notes[0],{slur:length,wedge:'crescendo',wedgeSpan:length,trillSpan:length});
  P.state.score=normalize(S());P.initial=clone(S());render()
 }
 function spans(length,start=0){
  const n=S().bars[0].notes[start];
  assert.equal(n.slur,length>1?length:undefined);
  assert.equal(n.wedgeSpan,length);
  assert.equal(n.trillSpan,length)
 }
 // Insert inside C-D-E-F. The three marks must still end on the original F.
 phrase();I=2;edit('insert','before');spans(5);
 assert.equal(firstPos(0,4).i,3);
 assert.equal(P.initial.bars[0].notes[0].slur,4);
 goHistory(true);spans(4);goHistory(false);spans(5);
 edit('delNote');spans(4);assert.equal(changes.length,0);
 I=3;edit('insert','after');spans(4);
 I=0;edit('insert','before');spans(4,1);
 I=1;edit('delNote');assert.ok(bar().notes.every(n=>!n.slur&&!n.wedge&&!n.trillSpan));
 // Removing the endpoint shortens the phrase. A slur needs at least two notes.
 phrase();I=3;edit('delNote');spans(3);
 I=2;edit('delNote');spans(2);
 I=1;edit('delNote');spans(1);
 // Splitting the phrase does not itself insert a note.
 phrase();I=2;splitMeasure();spans(4);
 edit('insert','before');spans(5);
 assert.equal(firstPos(1,2).i,3);
 edit('delNote');spans(4);
 I=1;edit('delNote');spans(3);
 // Nested and overlapping marks need independent endpoints.
 phrase();Object.assign(bar().notes[1],{slur:2,wedge:'diminuendo',wedgeSpan:5,trillSpan:4});
 B=1;I=1;edit('insert','before');spans(4);
 const inner=S().bars[0].notes[1];
 assert.equal(inner.slur,2);assert.equal(inner.wedgeSpan,6);assert.equal(inner.trillSpan,4);
 // A full rest and a placeholder each occupy one slot on the page.
 phrase(8);restructure(1,1);spans(9);
 edit('digit',2);spans(9);edit('delNote');spans(9);
 restructure(1,-1);spans(8);restructure(1,-1);spans(5);
 phrase(6);restructure(1,-1);spans(4);
 phrase(8);B=1;I=0;
 modal=(_title,_body,submit)=>submit();closeModal=noop;
 $('restCount').value='4';restSequence();spans(9);
 // A phrase extending beyond the current music is still being entered.
 phrase(15);edit('insert','before');spans(15);
}
