'use strict';
const snowflake='[0-9]{17,20}';
function receiptFromBot(content){
 return String(content??'').split('\n')[0].match(new RegExp('^お問い合わせ(?:への返信|を受け付けました|の対応が終了しました|の返信を受け付けました)（受付番号: ('+snowflake+')）$'))?.[1]??null;
}
function parseDM(content, referenceId){
 const raw=String(content??'').trim();
 const explicit=raw.match(new RegExp('^#('+snowflake+')(?=\\s|$)'));
 if(explicit && referenceId && explicit[1]!==referenceId) return {error:'返信先と指定した受付番号が異なります。'};
 const id=explicit?.[1]??referenceId;
 if(!id)return {error:'BOTの受付・返信DMを長押し（PCでは右クリック）して「返信」を選んでください。受付番号を先頭に #受付番号 と入力して送信することもできます。'};
 return {id,body:explicit?raw.slice(explicit[0].length).trim():raw};
}
function cooldown(ms, now=()=>Date.now()){
 const deadlines=new Map();
 return key=>{const time=now();for(const [k,v] of deadlines)if(v<=time)deadlines.delete(k);if(deadlines.has(key))return false;deadlines.set(key,time+ms);return true;};
}
module.exports={receiptFromBot,parseDM,cooldown};
