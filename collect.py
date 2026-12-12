import json,re,datetime,urllib.request,pathlib
from bs4 import BeautifulSoup
now=datetime.datetime.now(datetime.timezone.utc)
items=[]
errors=[]
deny=re.compile(r'убий|убит|погиб|труп|кров|насили|изнасил|пытк|расчлен|жесток|смерт|суицид|порно|шок|18\+|реклам|промокод|розыгрыш|мем|пранк|казино|ставки|теракт|взрыв|стрельб|войн|обстрел',re.I)
allow=re.compile(r'наук|исследован|учён|учен|технолог|программ|робот|инженер|нейросет|разработ|космос|открыти|изобрет|python|github|linux|open.source|компьютер|образован|олимпиад|эколог|энерг|телескоп|математ|физик|биолог|археолог',re.I)
for channel,name in [('retra','Ретранслятор'),('xor_journal','XOR')]:
 try:
  req=urllib.request.Request('https://t.me/s/'+channel,headers={'User-Agent':'Mozilla/5.0'})
  soup=BeautifulSoup(urllib.request.urlopen(req,timeout=30).read(),'html.parser')
  posts=soup.select('.tgme_widget_message')
  if not posts: raise ValueError('No public posts')
  for p in posts:
   body=p.select_one('.tgme_widget_message_text')
   date=p.select_one('time[datetime]')
   link=p.select_one('a.tgme_widget_message_date')
   if not body or not date or not link: continue
   dt=datetime.datetime.fromisoformat(date['datetime'])
   if not datetime.timedelta(0)<=now-dt<=datetime.timedelta(hours=24): continue
   t=' '.join(body.stripped_strings)
   if deny.search(t) or not allow.search(t): continue
   # Only short attributed headline excerpts; no media or embedded links.
   title=re.split(r'(?<=[.!?])\s+|\n',t)[0][:180]
   if len(title)<25 or deny.search(title): continue
   href=link.get('href','')
   if not href.startswith('https://t.me/'+channel+'/'): continue
   clean=re.sub(r'https?://\S+|@[\w_]+','',t)
   clean=re.sub(r'[\U0001F300-\U0001FAFF]','',clean).strip()
   sentences=re.split(r'(?<=[.!?])\s+',clean)
   complete=[z.strip() for z in sentences if 30<=len(z)<=350 and z[-1:] in '.!?']
   if not complete: continue
   title=complete[0]
   summary=' '.join(complete[1:3])
   if not summary: continue
   items.append(dict(title=title,summary=summary,source=name,url=href,date=dt.isoformat()))
 except Exception as e: errors.append(name+': '+str(e))
items.sort(key=lambda x:x['date'],reverse=True)
seen=set()
items=[x for x in items if not (x['title'].casefold() in seen or seen.add(x['title'].casefold()))][:15]
if len(errors)==2: raise SystemExit('Both sources unavailable; preserving previous edition')
pathlib.Path('edition.json').write_text(json.dumps(dict(generated=now.isoformat(),items=items,errors=errors),ensure_ascii=False,indent=2),encoding='utf-8')
