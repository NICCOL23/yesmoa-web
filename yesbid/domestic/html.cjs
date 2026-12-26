'use strict';
const {parse}=require('parse5');
function nodes(root){const found=[],stack=[root];while(stack.length){const n=stack.pop();found.push(n);for(const c of (n.childNodes||[]).toReversed())stack.push(c);}return found;}
function attr(n,key){return n?.attrs?.find(a=>a.name===key)?.value||'';}
function text(n){const stack=[n],parts=[];while(stack.length){const p=stack.pop();if(['script','style','nav','header','footer'].includes(p.tagName))continue;if(p.nodeName==='#text')parts.push(p.value);for(const c of (p.childNodes||[]).toReversed())stack.push(c);}return parts.join(' ').replace(/\s+/g,' ').trim();}
function document(html){return parse(html);}
function links(doc){return nodes(doc).filter(n=>n.tagName==='a'&&attr(n,'href'));}
function hasClass(n,c){return attr(n,'class').split(/\s+/).includes(c);}
module.exports={nodes,attr,text,document,links,hasClass};
