import os, json, base64, urllib.request, datetime
from zoneinfo import ZoneInfo
from icalendar import Calendar
import recurring_ical_events
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from cryptography.hazmat.primitives import hashes
def main():
    password=os.environ["FOX_PRESS_PASSWORD"]
    if len(password)<20: raise ValueError()
    tz=ZoneInfo("Europe/Moscow")
    now=datetime.datetime.now(tz)
    start=now.replace(hour=0,minute=0,second=0,microsecond=0)
    end=start+datetime.timedelta(days=2)
    events=[]
    for i in range(1,7):
        url=os.environ.get(f"CALENDAR_ICAL_URL_{i}","")
        if not url.startswith("https://calendar.google.com/"): raise ValueError()
        with urllib.request.urlopen(url,timeout=30) as response:
            raw=response.read(20000001)
        if len(raw)>20000000: raise ValueError()
        cal=Calendar.from_ical(raw)
        name=str(cal.get("X-WR-CALNAME",f"Календарь {i}"))
        for e in recurring_ical_events.of(cal).between(start,end):
            if str(e.get("STATUS","")).upper()=="CANCELLED": continue
            def stamp(v):
                return v.astimezone(tz).isoformat() if isinstance(v,datetime.datetime) and v.tzinfo else v.isoformat()
            events.append({"start":stamp(e.decoded("DTSTART")),"end":stamp(e.decoded("DTEND")) if "DTEND" in e else None,"title":str(e.get("SUMMARY","Без названия")),"calendar":name,"calendar_id":i})
    data=json.dumps({"generated":now.isoformat(),"events":sorted(events,key=lambda e:e["start"])},ensure_ascii=False).encode()
    salt=os.urandom(16); nonce=os.urandom(12)
    key=PBKDF2HMAC(algorithm=hashes.SHA256(),length=32,salt=salt,iterations=600000).derive(password.encode())
    ciphertext=AESGCM(key).encrypt(nonce,data,None)
    b=lambda x:base64.b64encode(x).decode()
    with open("calendar.enc.json","w") as f: json.dump({"v":1,"salt":b(salt),"nonce":b(nonce),"data":b(ciphertext)},f)
if __name__=="__main__":
    try: main()
    except Exception: raise SystemExit("Calendar export failed; check configuration.")
