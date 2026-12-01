const { Client, GatewayIntentBits, Partials, ChannelType, PermissionFlagsBits, MessageFlags, ButtonBuilder, ButtonStyle, ActionRowBuilder, EmbedBuilder, SlashCommandBuilder } = require('discord.js');
const {receiptFromBot,parseDM,cooldown}=require('./routing');
const allowDM=cooldown(5000),allowRateNotice=cooldown(5000),allowSubmit=cooldown(30000);
const {DISCORD_TOKEN,GUILD_ID,FORUM_ID,STAFF_ROLE_ID}=process.env;
if (![DISCORD_TOKEN,GUILD_ID,FORUM_ID,STAFF_ROLE_ID].every(Boolean)) throw Error('.env を設定してください');
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.DirectMessages],partials:[Partials.Channel]});
const types={bug:'🐛 不具合',question:'❓ 質問',request:'💡 要望',other:'💬 その他'};
const urgency={urgent:'🔴 急ぎ',normal:'🟡 通常',low:'🟢 低'};
const states={new:'🆕 未対応',working:'🔧 対応中',done:'✅ 対応済み'};
const row=(...buttons)=>new ActionRowBuilder().addComponents(...buttons);
const button=(id,label,style=ButtonStyle.Secondary)=>new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const label=(name,component)=>({type:18,label:name,component});
const select=(id,options)=>({type:3,custom_id:id,required:true,min_values:1,max_values:1,options:Object.entries(options).map(([value,label])=>({value,label}))});
const input=(id,style,max_length)=>({type:4,custom_id:id,style,required:true,max_length});
const modal={custom_id:'support:submit',title:'お問い合わせ',components:[label('種類',select('type',types)),label('緊急度',select('urgency',urgency)),label('件名',input('subject',1,70)),label('内容（個人情報は記載しないでください）',input('body',2,3500)),label('画像（任意・最大3枚）',{type:19,custom_id:'files',required:false,min_values:0,max_values:3})]};
const quiet={parse:[]};
const isStaff=i=>i.member?.roles?.cache?.has(STAFF_ROLE_ID)||i.memberPermissions?.has(PermissionFlagsBits.Administrator);
const ephemeral=MessageFlags.Ephemeral;
const receipt=(kind,id)=>`お問い合わせ${kind}（受付番号: ${id}）`;
const instructions='このDMのメッセージに「返信」して運営へ連絡できます。別の方法：#受付番号 の後に空白と内容を入力してください。';
async function imageFiles(files){
 const formats={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'};
 if(files.length>3||files.some(a=>!Object.hasOwn(formats,a.contentType)||a.size>8*1024*1024))throw Error('画像形式またはサイズが不正です');
 return Promise.all(files.map(async(a,n)=>{
  const url=new URL(a.url);
  if(url.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(url.hostname))throw Error('画像URLが不正です');
  const response=await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!response.ok)throw Error('画像取得失敗');
  const reader=response.body.getReader();let total=0;const chunks=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>8*1024*1024)throw Error('画像サイズ超過');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
  return {attachment:Buffer.concat(chunks),name:`image-${n+1}.${formats[a.contentType]}`};
 }));
}
async function ticketInfo(thread){
 if(!thread?.isThread()||thread.guildId!==GUILD_ID||thread.parentId!==FORUM_ID)throw Error('対象外の投稿');
 const forum=await forumFor(thread.guild);
 const starter=await thread.fetchStarterMessage();
 const owner=starter?.embeds[0]?.footer?.text?.match(/^申請者ID: ([0-9]{17,20})$/)?.[1];
 if(!owner||starter.author.id!==client.user.id)throw Error('申請者を特定できません');
 const closed=thread.appliedTags.includes(tag(forum,states.done));
 return {forum,owner,closed};
}
async function sendUser(id,content){const user=await client.users.fetch(id);return user.send({content,allowedMentions:quiet});}

async function forumFor(guild){
 const f=await guild.channels.fetch(FORUM_ID,{force:true});
 if(f?.type!==ChannelType.GuildForum) throw Error('FORUM_ID がフォーラムではありません');
 if(f.permissionsFor(guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)) throw Error('フォーラムの @everyone の閲覧権限を拒否してください');
 return f;
}
const tag=(forum,name)=>{const t=forum.availableTags.find(t=>t.name===name);if(!t)throw Error('タグが不足: '+name);return t.id;};
client.once('clientReady',async()=>{
 try{const g=await client.guilds.fetch(GUILD_ID);await g.commands.create(new SlashCommandBuilder().setName('support-panel').setDescription('お問い合わせパネルを設置').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).toJSON());console.log('Ready: '+client.user.tag);}catch(e){console.error(e);}
});
client.on('interactionCreate',async i=>{
 if(i.guildId!==GUILD_ID)return;
 try{
  if(i.isChatInputCommand()&&i.commandName==='support-panel'){
   if(!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild))return i.reply({content:'権限がありません。',flags:ephemeral});
   await i.deferReply({flags:ephemeral});await forumFor(i.guild);
   await i.channel.send({embeds:[new EmbedBuilder().setTitle('📩 お問い合わせ').setDescription('ご質問・不具合・要望などは下のボタンから送信してください。\n内容は運営専用フォーラムに送信されます。返信はBOTのDMで届きます。DMを受信できるようにしてください。\n個人情報やパスワードは記載しないでください。').setColor(0x5865f2)],components:[row(button('support:open','📩 お問い合わせする',ButtonStyle.Primary))]});
   return i.editReply('パネルを設置しました。');
  }
  if(i.isButton()&&i.customId==='support:open')return i.showModal(modal);
  if(i.isModalSubmit()&&i.customId==='support:submit'){
   await i.deferReply({flags:ephemeral});
   const f=await forumFor(i.guild), type=i.fields.getStringSelectValues('type')[0], level=i.fields.getStringSelectValues('urgency')[0], subject=i.fields.getTextInputValue('subject').trim(), body=i.fields.getTextInputValue('body').trim();
   if(!subject||!body||!Object.hasOwn(types,type)||!Object.hasOwn(urgency,level))return i.editReply('入力内容を確認してください。');
   const files=[...(i.fields.getUploadedFiles('files',false)?.values()??[])];
   if(files.some(a=>!['image/png','image/jpeg','image/webp','image/gif'].includes(a.contentType)||a.size>8*1024*1024))return i.editReply('画像はPNG/JPEG/WebP/GIF、1枚8MB以下で送信してください。');
   if(!allowSubmit(i.user.id))return i.editReply('連続送信を防止するため、30秒ほど間隔を空けてください。');
   const attachments=await imageFiles(files);
   const thread=await f.threads.create({name:`${types[type]}｜${subject}`.slice(0,100),appliedTags:[tag(f,states.new),tag(f,types[type]),tag(f,urgency[level])],message:{content:`<@&${STAFF_ROLE_ID}> <@${i.user.id}>`,allowedMentions:{parse:[],roles:[STAFF_ROLE_ID]},embeds:[new EmbedBuilder().setTitle(subject).setDescription(body).addFields({name:'種類',value:types[type],inline:true},{name:'緊急度',value:urgency[level],inline:true}).setFooter({text:`申請者ID: ${i.user.id}`}).setTimestamp().setColor(0x5865f2)],files:attachments,components:[row(button('support:working','対応中'),button('support:done','対応済み',ButtonStyle.Success),button('support:reply','DMで返信',ButtonStyle.Primary))]}});
   let dmOK=true;
   try{await sendUser(i.user.id,`${receipt('を受け付けました',thread.id)}\n件名: ${subject}\n\n${instructions}`);}catch(e){dmOK=false;console.warn('受付DM送信不可:',e.code??e.name);}
   return i.editReply(`お問い合わせを受け付けました。\n受付番号: ${thread.id}\n${dmOK?'BOTからの受付DMをご確認ください。':'受付DMを送信できませんでした。DM設定を確認し、BOTへ #'+thread.id+' と内容を送信してください。'}`);
  }
  if((i.isButton()||i.isModalSubmit())&&['support:working','support:done','support:reply','support:reply-submit'].includes(i.customId)){
   if(!isStaff(i)||!i.channel?.isThread()||i.channel.parentId!==FORUM_ID)return i.reply({content:'運営専用の操作です。',flags:ephemeral});
   if(i.customId==='support:reply')return i.showModal({custom_id:'support:reply-submit',title:'申請者にDMで返信',components:[label('返信内容',input('reply',2,1500))]});
   await i.deferReply({flags:ephemeral});
   const f=await forumFor(i.guild);
   const ticket=await client.channels.fetch(i.channel.id,{force:true});
   const {owner,closed}=await ticketInfo(ticket);
   if(i.customId==='support:reply-submit'){
    if(closed||ticket.locked)return i.editReply('対応終了またはロック済みです。必要なら対応中に変更してください。');
    const body=i.fields.getTextInputValue('reply').trim();
    if(!body)return i.editReply('返信内容を入力してください。');
    try{await sendUser(owner,`${receipt('への返信',i.channel.id)}\n\n${body}\n\n${instructions}`);}catch(e){return i.editReply('DMを送信できませんでした。相手のDM設定を確認してください。');}
    try{if(ticket.archived)await ticket.setArchived(false,'運営からの返信');await ticket.send({embeds:[new EmbedBuilder().setTitle('運営からの返信（DM送信済み）').setDescription(body).setFooter({text:`担当者ID: ${i.user.id}`}).setTimestamp().setColor(0x5865f2)],allowedMentions:quiet});}catch(e){console.error(e);return i.editReply('DMは送信されましたが、フォーラムへの記録に失敗しました。再送は不要です。');}
    return i.editReply('DMを送信しました。');
   }
   const state=i.customId.split(':')[1], ids=Object.values(states).map(n=>tag(f,n));
   if(ticket.appliedTags.includes(tag(f,states[state])))return i.editReply('すでにそのステータスです。');
   await ticket.setAppliedTags([...ticket.appliedTags.filter(id=>!ids.includes(id)),tag(f,states[state])]);
   let notice='';
   if(state==='done'){
    try{await sendUser(owner,`${receipt('の対応が終了しました',i.channel.id)}\nお問い合わせありがとうございました。この受付番号への返信は終了しました。必要に応じて新規のお問い合わせを作成してください。`);notice='\n終了DMを送信しました。';}catch(e){notice='\n終了DMは送信できませんでした。';}
   }
   return i.editReply(`ステータスを「${states[state]}」に変更しました。${notice}`);
  }
 }catch(e){console.error(e);const msg='処理に失敗しました。BOTの権限や設定を確認してください。';try{if(i.deferred)await i.editReply(msg);else if(!i.replied)await i.reply({content:msg,flags:ephemeral});}catch{}}
});
client.on('messageCreate',async message=>{
 if(message.guildId||message.channel.type!==ChannelType.DM||message.author.bot||message.system)return;
 const respond=content=>message.channel.send({content,allowedMentions:quiet});
 if(!allowDM(message.author.id)){
  if(allowRateNotice(message.author.id))await respond("連続送信のため転送していません。5秒以上空けて、受付DMへの返信として再送してください。").catch(()=>{});
  return;
 }
 try{
  let ref=null;
  if(message.reference?.messageId){
   const previous=await message.fetchReference().catch(()=>null);
   if(previous?.author.id===client.user.id)ref=receiptFromBot(previous.content);
  }
  const route=parseDM(message.content,ref);
  if(route.error)return await respond(route.error);
  const thread=await client.channels.fetch(route.id,{force:true}).catch(()=>null);
  const info=await ticketInfo(thread).catch(()=>null);
  if(!info||info.owner!==message.author.id)return await respond('受付番号を確認してください。ご本人の問い合わせのみ返信できます。');
  if(info.closed||thread.locked)return await respond('このお問い合わせは対応終了またはロック済みです。必要な場合は新規のお問い合わせを作成してください。');
  const files=[...message.attachments.values()];
  if(!route.body&&!files.length)return await respond('文章または画像を送信してください。');
  if(files.length>3||files.some(a=>!['image/png','image/jpeg','image/webp','image/gif'].includes(a.contentType)||a.size>8*1024*1024))return await respond('画像はPNG/JPEG/WebP/GIF、最大3枚・1枚8MB以下です。');
  const attachments=await imageFiles(files);
  // Recheck ticket and forum privacy after downloading images.
  const current=await client.channels.fetch(route.id,{force:true});
  const latest=await ticketInfo(current);
  if(latest.owner!==message.author.id||latest.closed||current.locked)return await respond('このお問い合わせには現在返信できません。');
  if(current.archived)await current.setArchived(false,'申請者からの返信');
  await current.send({content:`<@&${STAFF_ROLE_ID}>`,allowedMentions:{parse:[],roles:[STAFF_ROLE_ID]},embeds:[new EmbedBuilder().setTitle('📩 申請者からの返信').setDescription(route.body||'（画像のみ）').setFooter({text:`申請者ID: ${message.author.id} / DM ID: ${message.id}`}).setTimestamp().setColor(0x57f287)],files:attachments});
  // Do not claim forwarding failed if only the acknowledgement fails.
  await respond(`${receipt('の返信を受け付けました',route.id)}\n運営へ転送しました。`).catch(e=>console.warn('転送済み・確認DM失敗:',e.code??e.name));
 }catch(e){console.error('DM処理エラー:',e.code??e.name);await respond('転送処理でエラーが発生しました。運営に受付番号を伝えて確認してください。').catch(()=>{});}
});
const {startHealthServer}=require('./health');
const healthServer=startHealthServer(()=>client.isReady());
client.login(DISCORD_TOKEN).catch(error=>{
 console.error('Discord login failed:',error.code??error.name);
 healthServer.close();
 client.destroy();
 process.exitCode=1;
});

