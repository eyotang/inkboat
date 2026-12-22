import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { initial,decode } from "../src/core/library.ts";
import { referenceActions } from "../src/core/referenceTree.ts";
import { richDocument } from "../src/core/referenceTreeRich.ts";
import { richSame,localPicture } from "../src/core/referenceTreeRichTypes.ts";
import { referenceText,referencePrompt } from "../src/core/referenceTreeText.ts";
import { exportArchive,importArchive,unpack } from "../src/exchange/archive.ts";
import { exportBookJson,parseBookJson } from "../src/exchange/bookTransfer.ts";
import { prepareDatabase,readDatabase,databaseStatements } from "../src/exchange/database.ts";
const head='<h2 data-i="1">旧港</h2>';
const line='<p data-private="x > y"><strong data-note="stay">潮声</strong>隔岸&amp;黎明</p>';
const chart='<table style="width: 100%;"><tbody data-label="航海"><tr><th colSpan="2" rowSpan="1" width="auto">时间</th></tr><tr><td width="140"><span style="color:#345678">三更</span></td><td data-test="keep">回港</td></tr></tbody></table>';
const image='<p><img src="https://example.invalid/sealed.png" alt="帆" data-href="private" style="width: 50%;height: 96px;opacity: .8;" data-author="11"/></p>';
const unknown='<div data-w-e-type="video"><iframe src="file:///local/unopened"></iframe></div>';
const html=head+line+chart+image+unknown;
function document(content=html,plainHtml=false){
 const card={kind:"大纲",title:"风浪",content,material:{plainHtml}};
 const edit=richDocument(card);
 edit.prime(edit.doc);
 return {card,edit,doc:structuredClone(edit.doc)};
}
test("编辑 WangEditor 的混排表格单元格，其它标题、图片、嵌入对象和带引号的未知属性逐字保留",()=>{
 const {card,edit,doc}=document();
 assert.deepEqual(edit.write(doc),{content:html,plain:false});
 const [,para,grid,img,video]=doc.content;
 assert.equal(grid.type,"table");
 assert.equal(grid.content[0].content[0].attrs.colspan,2);
 assert.equal(grid.content[1].content[0].attrs.colwidth[0],140);
 assert.equal(img.content[0].attrs.src,"");
 assert.equal(video.type,"refBlock");
 grid.content[1].content[0].content[0].content[0].text="拂晓";
 assert.equal(edit.write(doc).content,html.replace("三更","拂晓"));
 para.content[0].text="潮<水>&风";
 assert.equal(edit.write(doc).content,html.replace("三更","拂晓").replace("潮声","潮&lt;水&gt;&amp;风"));
 assert.match(referenceText(card),/时间\n三更\t回港/);
 assert.doesNotMatch(referencePrompt(card,{}).text,/private|file:|https?:|src=|iframe|data-author/);
 assert.equal(card.content,html);
 assert.equal(richSame(card,edit.write(doc)),false);
});
test("图像调整仅修改目标尺寸，外链和本地路径均不交给原生图片控件，未知节点保留",()=>{
 const {edit,doc}=document();
 const img=doc.content[3].content[0];
 assert.equal(img.attrs.size,"50%");
 img.attrs.size="30%";
 const next=edit.write(doc).content;
 assert.ok(next.includes("width: 30%"));
 assert.ok(next.includes("opacity: .8"));
 assert.ok(next.includes('data-author="11"'));
 assert.ok(next.includes('src="https://example.invalid/sealed.png"'));
 assert.ok(next.endsWith(unknown));
 for (const v of ["file:///local", "https://example.invalid/", "data:image/svg+xml;base64,AAAA", "data:image/png;base64,AAAA"])assert.equal(localPicture(v),"");
 const broken=document('<table><tr><td rowspan="4">保留</td></tr></table><p>旁白</p>');
 assert.equal(broken.doc.content[0].type,"refBlock");
 broken.doc.content[1].content[0].text="新旁白";
 assert.equal(broken.edit.write(broken.doc).content,broken.card.content.replace("旁白","新旁白"));
 assert.throws(()=>document("<table><tr>破损</table>"));
});
test("清除样式和原生新增表格输出 WangEditor 的内联单元格，不引入编辑器私有属性",()=>{
 const {edit,doc}=document("细雨",true);
 const phrase=doc.content[0].content[0];
 phrase.marks=[{type:"bold"},{type:"textStyle",attrs:{color:"#412222",backgroundColor:"#ffeeaa"}}];
 assert.equal(edit.write(doc).content,'<p><strong><span style="color: #412222;background-color: #ffeeaa;">细雨</span></strong></p>');
 delete phrase.marks;
 assert.deepEqual(edit.write(doc),{content:"细雨",plain:true});
 doc.content.push({type:"table",content:[{type:"tableRow",content:[{type:"tableHeader",content:[{type:"paragraph",content:[{type:"text",text:"海况"}]}]}]}]});
 assert.equal(edit.write(doc).content,'<p>细雨</p><table style="width: 100%;"><tbody><tr><th colSpan="1" rowSpan="1" width="auto">海况</th></tr></tbody></table>');
});
test("设定与大纲从纯文本升级后，ZIP、SQLite、单书 JSON 保持排版、表格和未知图文",async()=>{
 const lib=initial(),owner=lib.books[0];
 for(const kind of ["大纲","设定"]){
  const c=referenceActions(owner,kind).add();
  c.content="原始内容";
  c.material.plainHtml=true;
 }
 const base=exportArchive(lib);
 const original=importArchive(base,"tags").data;
 for(const c of original.books[0].cards){
  c.content=html;
  c.material.plainHtml=false;
 }
 const zip=exportArchive(original,base);
 const ref=JSON.parse(new TextDecoder().decode(unpack(zip).files["idb/reference.json"])).records[0].value;
 for(const row of [ref.outlineNodes.find(n=>n.nodeType===1),ref.worldSettings[0]])assert.equal(row.inkboatPlainHtml,undefined);
 const plan=prepareDatabase(zip), db=new DatabaseSync(":memory:");
 try{
   db.exec([...databaseStatements(plan.tables)].join(""));
   const sqlite=await readDatabase(async sql=>db.prepare(sql).all(),plan.assets);
   for(const next of [decode(JSON.stringify(original)).books[0],parseBookJson(exportBookJson(original.books[0])).book,importArchive(zip,"z").data.books[0],importArchive(sqlite.bytes,"s").data.books[0]]){
     for(const kind of ["大纲","设定"]){
       const c=next.cards.find(row=>row.kind===kind);
       assert.equal(c.content,html);
       assert.notEqual(c.material?.plainHtml,true);
       assert.equal(richDocument(c).doc.content[2].type,"table");
     }
   }
 }finally{db.close()}
});
import {cardDetails} from "../src/core/cards.ts";
import {materialReferences,indexMaterials} from "../src/core/materialIndex.ts";
import {prepareOutline} from "../src/core/materials.ts";
test("Agent 资料读取与助手上下文只给出图文段落的文字，本地版本和图像更改保护不丢",()=>{
 const owner=initial().books[0];
 const secret='<p>文字<a href="file:///secret">链接</a><img src="data:image/png;base64,iVBORw0KGgoHiddenContent"/><img src="https://example.invalid/private.png"></p>';
 const card={kind:"大纲",title:"片段",content:secret,removed:false,materialId:7};
 owner.cards.push(card,{...card,kind:"设定",world:{type:0}});
 for(const result of [cardDetails(card),referencePrompt(card,{}).text,materialReferences(owner,owner.cards),materialReferences(owner,owner.cards,{entity:"outline"}),materialReferences(owner,owner.cards,{entity:"world_setting"})]){
   assert.doesNotMatch(result,/file:|secret|data:image|HiddenContent|example\.invalid|src=|private.png/);
   assert.match(result,/文字链接/);
 }
 assert.equal(indexMaterials(owner,owner.cards).find(row=>row.card===card).fields.content,secret);
 const steps=[{call:{name:"read_references",args:{}},result:materialReferences(owner,owner.cards)}];
 const request={outlineId:"7",title:card.title,content:"拟调整"};
 assert.ok(prepareOutline(owner,owner.cards,request,steps).basis.length);
 card.content=secret.replace("private.png","another.png");
 assert.throws(()=>prepareOutline(owner,owner.cards,request,steps),/资料发生变化/);
 card.content='<p>内容<img src="data:image/jpeg;base64,HiddenContent';
 assert.doesNotMatch(referencePrompt(card,{}).text,/HiddenContent/);
 assert.doesNotMatch(materialReferences(owner,owner.cards),/HiddenContent/);
});
test("分段表头、跨行合并、列提示与脚注在编辑正文格之后继续保留",()=>{
 const h='<table data-note="沿岸"><caption>潮汐</caption><colgroup><col width="90"><col></colgroup><thead data-header="一"><tr><th>日期</th><th>风向</th></tr></thead><tbody><tr><td rowSpan="2">初一</td><td>西</td></tr><tr><td>东</td></tr></tbody><tfoot><tr><td colspan="2">记于雾湾</td></tr></tfoot></table>';
 const {doc,edit}=document(h);
 const table=doc.content[0];
 assert.equal(table.type,"table");
 table.content[2].content[0].content[0].content[0].text="东北";
 assert.equal(edit.write(doc).content,h.replace(">东<",">东北<"));
});
