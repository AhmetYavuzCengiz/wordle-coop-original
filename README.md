# Turkce Wordle Coop

Solo, 1v1 ve 2-4 kisilik coop oda modlari olan Turkce Wordle prototipi.

## Calistirma

```bash
node server.js
```

Ardindan tarayicida `http://localhost:5173` adresini ac.

HTML dosyasini dogrudan `file://` ile acarsan arayuz yuklenir, ama oda kurma ve canli oyun icin yine `node server.js` calismalidir.

## Oyun Akisi

- Bir oyuncu oda kurar, digerleri 6 haneli oda koduyla katilir.
- Oyun en az 2 oyuncu oldugunda baslatilabilir.
- `Solo Dene` butonu tek kisi test oyunu acar ve turu otomatik baslatir.
- `1v1 Kur` butonu iki kisilik rekabetci mac odasi acar.
- Ayni bilgisayarda test etmek icin ikinci oyuncuyu yeni sekmede veya baska tarayicida odaya katabilirsin.
- Sunucu her turda gizli 5 harfli Turkce kelime secer.
- Tahminler sozluk kontrolunden gecer; ek kabul edilecek kelimeler `words/valid-guesses.txt` dosyasina yazilir.
- Takimin toplam 6 ortak tahmin hakki vardir.
- Kelime bulununca veya haklar bitince rank puanlari guncellenir.
- Oda en fazla 4 oyuncu kabul eder.

## Rank Mantigi

Her oyuncu 0 puanla baslar. Tur sonucu `data/leaderboard.json` dosyasina yazilir.

- 1v1'de esit puanda kazanan +10 puan alir, kaybeden -10 puan alir.
- Puan farkina gore kazananin aldigi ve kaybedenin kaybettigi puan degisir.
- Daha dusuk puanli oyuncu kazanirsa daha fazla puan alir.
- Daha yuksek puanli oyuncu kazanirsa daha az puan alir.
- 1v1 maclari `data/match-history.json` dosyasina yazilir.
