'use strict';
const test=require('node:test');
// Python's standard library provides XML parsing on Node. The test adapter
// exposes only the DOM methods used by the single-part reader.
const python=process.env.PYTHON || (process.platform==='win32' ? 'py' : 'python3');
const flags=python==='py'?['-3']:[];
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const read=f=>fs.readFileSync(path.join(__dirname,'..','web',f),'utf8');
class DOMParser{
 parseFromString(src){
  const tree=execFileSync(python,[...flags,'-I','-B','-S','-c',`
import sys,json,xml.etree.ElementTree as ET
def tree(e):
    return [e.tag,e.attrib,e.text or "",list(map(tree,e))]
json.dump(tree(ET.parse(sys.stdin.buffer).getroot()),sys.stdout)
`],{input:src,encoding:'utf8',maxBuffer:8*1024*1024});
  function element([localName,attrs,textContent,kids]){
   const children=kids.map(element);
   return {localName,textContent,children,getAttribute:k=>attrs[k]??null,hasAttribute:k=>Object.hasOwn(attrs,k),
    getElementsByTagNameNS(ns,k){return children.flatMap(c=>[...(c.localName===k?[c]:[]),...c.getElementsByTagNameNS(ns,k)])}}
  }
  return {documentElement:element(JSON.parse(tree)),getElementsByTagName:()=>[]}
 }
}
const source=read('core.js').replace(/^const seed=unpack.*$/m,'')+'\n'+read('xml.js')+'\n'+read('staffxml.js');
const {parse,write,warning,normalize,defaultScore}=Function('window','DOMParser',source+
 '\nreturn {parse:window.xml3.parse,write:staffMusicXML,warning:staffXMLOrderWarning,normalize,defaultScore}')({},DOMParser);
const load=xml=>parse(new File([xml],'test.musicxml'));
const make=(bars,play,first=1)=>normalize({...defaultScore(),bars:bars.map((b,i)=>({id:i+first,notes:'C4:w',...b})),play});
const start={repeat_start:true},end={repeat_end:true};
async function roundtrip(score,counts){
 const before=structuredClone(score),xml=write(score);
 assert.equal(warning(score),'');
 assert.deepEqual(score,before);
 assert.deepEqual([...xml.matchAll(/<repeat direction="backward"(?: times="(\d+)")?\/>/g)].map(m=>Number(m[1]||2)),counts);
 const result=await load(xml);
 assert.deepEqual(result.score.play,score.play);
 assert.deepEqual(result.score.bars.map(m=>m.id),score.bars.map(m=>m.id))
}
test('反复次数、一房二房和连续反复能往返 MusicXML', async () => {
 const legacy=make([start,end]);
 const old=write(legacy);
 assert.match(old,/<repeat direction="backward"\/>/);
 const imported=await load(old.replace('direction="backward"','direction="backward" times="3"'));
 assert.deepEqual(imported.score.play,[1,2,1,2,1,2]);
 await roundtrip(imported.score,[3]);
 await roundtrip(make([start,end],[1,2,1,2]),[2]);
 await roundtrip(make([{},end],[1,2,1,2,1,2]),[3]);
 await roundtrip(make([{...start,...end}],Array(12).fill(1)),[12]);
 await roundtrip(make([{},start,end,start,end,{}],[0,1,2,1,2,1,2,3,4,3,4,3,4,3,4,5],0),[3,4]);
 await roundtrip(make([start,{...end,ending:'1.'},{...start,ending:'2.'},end],[1,2,1,3,4,3,4,3,4]),[2,3]);
 await roundtrip(make([{},{}]),[]);
 assert.equal(warning(make([{},{}],[1,2])),'');
});

test('复杂演奏顺序提示复核，导出仍保留谱面反复记号', () => {
 for(const score of [
  make([start,end,{}],[1,2,1,2,1,2,3,1,3]),
  make([start,end,{}],[1,2,1,3]),
  make([start,end],[1,2]),
  make([{},{}],[1,2,1,2]),
  make([start,start,end,end],[1,2,3,2,3,4,1,2,3,2,3,4]),
  make([{...start,...end}],Array(13).fill(1))
 ]){
  assert.match(warning(score),/反复次数和跳转/);
  const xml=write(score);
  assert.doesNotMatch(xml,/ times="/);
  assert.equal((xml.match(/direction="backward"/g)||[]).length,score.bars.filter(b=>b.repeat_end).length)
 }
});

test('不支持的次数和跳转需要明确提示', async () => {
 const old=write(make([start,end]));
 const invalid=await load(old.replace('direction="backward"','direction="backward" times="0"'));
 assert.equal(invalid.score.play,undefined);
 assert.ok(invalid.warnings.some(w=>w.includes('反复次数')));
 const jump=await load(old.replace('</measure>','<sound dacapo="yes"/></measure>'));
 assert.match(warning(jump.score,jump.warnings.join(' ')),/跳转/);
 assert.match(warning(make([{text:'D.S. al Coda'}])),/跳转/);
});

test('保留署名、文字、双线、连奏、跨小节渐弱和颤音波线', async () => {
 const score=make([
  {text:'Andante',notes:[
   {p:'C4',d:'q',dyn:'mf',slur:3},
   {p:'D4',d:'q',trillSpan:3,wedge:'diminuendo',wedgeSpan:3},
   {p:'E4',d:'h',text:'rit.'}
  ]},
  {double:true,notes:[{p:'F#4',d:'q'},{p:'R',d:'q'},{p:'F4',d:'h'}]}
 ]);
 score.credit='甲作曲　乙编配';
 const xml=write(score);
 const result=normalize((await load(xml)).score);
 assert.equal(result.credit,score.credit);
 assert.equal(result.transpose,score.transpose);
 assert.deepEqual(result.bars,score.bars);
 // A changed creator in a different application takes precedence over the old byline.
 const updated=await load(xml.replace('>甲</creator>','>丙</creator>'));
 assert.match(updated.score.credit,/丙/);
 assert.doesNotMatch(updated.score.credit,/甲/);
});
