'use strict';
// Use the actual import-dialog handlers and in-memory fields. No database or browser.
const test = require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=['core','files','number-text','staff','reverse'].map(name=>
 fs.readFileSync(path.join(__dirname,'..','web',name+'.js'),'utf8')).join('\n').replace(/^const seed=unpack.*$/m,'');
const fields=new Map(),messages=[],unsaved=new Set();
const field=(id,_,value='')=>{
 fields.set(id,{value:String(value),focus(){},setAttribute(){}});
 return ''
};
const document={getElementById(id){
 if(id==='fplay'||id==='scanAgain')return null;
 if(!fields.has(id))field(id);
 return fields.get(id)
}};
const el=id=>document.getElementById(id);
let submit,added;
const stubs={
 document,field,select:(id,name,_,v)=>field(id,name,v),grid:()=>'',val:id=>String(el(id).value).trim(),
 modal:(_,__,confirm)=>{el('dialog').open=true;submit=confirm},closeModal:()=>{el('dialog').open=false},
 fixedNumbers:p=>!!p.numberReference,project:(score,_,origin)=>({state:{score},origin,versions:[]}),
 unsaved,add:p=>(added={...p,id:'test'}),toast:t=>messages.push(t)
};
const api=Function(...Object.keys(stubs),source+
 '\nreturn {numberImport,prepareStaffImport,parseNumberText,audit,effective,setBarMeter,number}')(...Object.values(stubs));
async function load(text,{part,fail=false}={}){
 fields.clear();messages.length=0;unsaved.clear();added=null;
 if(fail)unsaved.add('test');
 api.numberImport();
 el('numTextTab').onclick();
 el('numNotes').value=text;el('numNotes').oninput();
 if(part){el('numPart').value=part;el('numPart').onchange()}
 await submit();
 assert.equal(el('dialog').open,false);
 if(fail)assert.deepEqual(messages,[]);else assert.match(messages[0],/已另存到曲库/);
 const s=added.state.score;
 assert.deepEqual(added.initial,s);assert.notEqual(added.initial,s);
 assert.deepEqual(api.audit(s).items,[],text);
 return s
}
test('连奏起音的临时变音不改变调号', async () => {
 for(const text of ['1=C (b7 1) 2 3 | 7 6 5 4','１＝Ｃ\r\n（降７　１）２３｜７６５４']){
  const s=await load(text);
  assert.equal(s.signature,0);
  assert.deepEqual(s.bars[0].notes[0],{p:'Bb4',d:'q',acc:true,slur:2});
  assert.equal(s.bars[1].notes[0].p,'B4');
 }
 const sharp=await load('1=C (#4 5) 6 7 | 4 5 6 7');
 assert.equal(sharp.bars[0].notes[0].p,'F#4');assert.equal(sharp.bars[1].notes[0].p,'F4');
});

test('区分拍号和八分音符的减时线', async () => {
 for(const text of ['1=C 4/ 4 3 2 1/','１＝Ｃ　４／　４３２１／','4/ 4 3 2 1/','1=C\n4/\t4 3 2 1/']){
  const s=await load(text);
  assert.equal(s.meter,'4/4');
  assert.deepEqual(s.bars[0].notes.map(n=>n.p+':'+n.d),['F4:e','F4:q','E4:q','D4:q','C4:e']);
 }
});

test('降 B 乐器按记谱音读取并正确移调，支持全角输入', async () => {
 const bb=await load('１＝♭Ｂ（♭７）　拍号：４／ ４\r\n１７♮７７｜７７，１１’‖',{part:'bb'});
 assert.equal(bb.signature,-1);assert.equal(bb.anchor,'C4');
 assert.equal(api.number(api.effective(bb)[0],bb.bars[0].notes[0]).midi,58);
 assert.equal(bb.bars[1].notes[0].p,'Bb4');
});

test('简谱拍号可用多种写法，编辑仅改变当前小节', async () => {
 for(const head of ['1=D 3/4','1=D 3 / 4','1=D\n拍号：３／ ４','1=D 3/4|']){
  const s=await load(head+'\n1 2 3 | #4 5 6 | 7 1\' 0 |');
  assert.equal(s.signature,2);assert.equal(s.meter,'3/4');
  api.setBarMeter(s,1,'2/4',api.effective(s));
  assert.deepEqual(api.effective(s).map(b=>b.meter),['3/4','2/4','3/4']);
 }
 assert.equal((await load('６／８\n1/2/3/4/5/6/')).meter,'6/8');
});

test('跨小节延音保持音高，之后恢复调内音', async () => {
 const score=await load('1=C 1 2 3 #4~ | 4 4 3 2');
 const first=score.bars[0].notes.at(-1);
 assert.equal(first.tie,true);
 assert.equal(first.p,'F#4');
 assert.deepEqual(score.bars[1].notes.map(n=>n.p),['F#4','F4','E4','D4']);
 assert.throws(()=>api.parseNumberText('1~ | 2',score),/同一音高/);
});

test('保存失败时不显示成功，转为五线谱后保留独立的导入稿', async () => {
 const demo=await load('1 2 3 4 | 5 - 5 0 | (6/ 5/) 4 3 2 | 1 - - - |',{fail:true});
 assert.equal(demo.bars.length,4);assert.equal(demo.bars[2].notes[0].slur,2);
 assert.throws(()=>api.parseNumberText('1/2 3',demo),/两个音/);
 const old={state:{score:demo},initialLinks:{0:{page:2}},versions:[]};
 api.prepareStaffImport(old);assert.ok(!('initialLinks' in old));
 old.initialLinks={0:{page:1}};api.prepareStaffImport(old);
 assert.equal(old.initialLinks[0].page,1);
 const ref=old.initial.bars[0].notes[0].p;
 old.state.score.bars[0].notes[0].p='G4';
 assert.equal(old.initial.bars[0].notes[0].p,ref);
});
