# Négy forrásból készülő HTML–CSS generálás

## Cél

A sikeres Figma-importálás és a letölthető `figma-design.js` megmarad. Ezután három új kódmező jelenik meg, és a négy forrásból a Lovable AI külön HTML- és CSS-fájlt készít.

Az AI használatát, a négy kódforrás továbbítását és a használati költséget jóváhagytad. A Figma hozzáférési token továbbra is kizárólag a böngészőből, közvetlenül a Figmához kerül.

## Ellenőrzött kiindulópont

- Az importálás eredménye a `FigmaWorkspace` felületén jelenik meg, másolási és letöltési lehetőséggel.
- Az import eredménye tartalmazza a generált fájl teljes szövegét; ezt fel tudjuk használni első forrásként, újabb feltöltés nélkül.
- Az alkalmazásnak van fájlletöltési és szövegmásolási segédje.
- A megvizsgált import utáni felületen még nincs három kódmező vagy HTML–CSS generálás.

## Felhasználói folyamat

```text
Figma-keret sikeres importálása
          ↓
1. figma-design.js — automatikusan rendelkezésre áll
2. JSX-kód — beilleszthető
3. A JSX-hez tartozó CSS — beilleszthető
4. Teljes Figma CSS — beilleszthető
          ↓
HTML és CSS generálása
          ↓
index.html + styles.css
Kód megtekintése, másolása és külön letöltése
```

## Megvalósítási sorrend

### 1. Három kódmező az import eredménye alatt

- A mezők csak sikeres import után jelennek meg, a meglévő eredménykártya alatt.
- Feliratuk: „JSX-kód”, „A JSX-hez tartozó CSS”, „Teljes Figma CSS”.
- Többsoros, állítható magasságú, saját görgetésű szövegmezők készülnek, kódhoz illő betűtípussal.
- A teljes Figma CSS mező legalább 5000 sor beillesztését kezeli; a felület nem nő több ezer sor magasra.
- Sor- és méretszámláló jelzi a beillesztett tartalom nagyságát. Nem alkalmazunk minden leütéskor teljes kódszínezést.
- Az első forrást a meglévő importeredmény jelzi, nem kell a `figma-design.js` tartalmát ismét beilleszteni.

### 2. Ellenőrzés és generálás indítása

- A generálás csak sikeres import és mindhárom kitöltött kódmező esetén indítható.
- A gomb előtt rövid tájékoztatás jelzi az AI használatát és költségét.
- A szövegmező befogadóképességét külön kezeljük a választott AI-modell bemeneti korlátjától. A sorok száma önmagában nem határozza meg a feldolgozhatóságot.
- A teljes kérés méretét ellenőrizzük. Túl nagy bemenetnél egyértelmű üzenet jelenik meg; nem vágjuk le észrevétlenül a forrásokat.
- Egyidejűleg egy generálás futhat. A folyamat állapota és egy „Leállítás” gomb látható.

### 3. A négy forrás AI-alapú összehangolása

- Mind a négy forrást külön megjelölve adjuk át a modellnek, a Figma token nélkül.
- Alapértelmezett összehangolás: a JSX adja a tartalmat és a szerkezeti kiindulópontot; a hozzá tartozó CSS segíti az osztályok megfeleltetését; a Figma-adatok és a teljes Figma CSS adják a vizuális referenciát.
- A modell nem pusztán összefűzi a CSS-eket: feloldja a felismert ütközéseket, és a HTML-ben ténylegesen használt osztályokhoz készít stílusokat.
- Az eredmény önálló HTML-dokumentum és hozzá kapcsolódó CSS, React-függőség nélkül. A HTML a `styles.css` fájlra hivatkozik.
- Dinamikus React-működés, hiányzó képek, betűtípusok vagy nem eldönthető eltérések esetén az eredmény mellett figyelmeztetés jelenik meg. Két statikus fájl nem garantálja tetszőleges React-logika megtartását vagy a pixelpontos egyezést.
- A beillesztett források adatként szerepelnek, a bennük található utasítások nem írhatják felül a generálási szabályokat.

### 4. Eredmény és letöltés

- Két külön kódnézet: „HTML” és „CSS”, saját másolási és letöltési gombbal.
- A fájlnevek `index.html` és `styles.css`; ugyanabba a mappába mentve használhatók együtt.
- A letöltési gombok csak teljes, ellenőrzött eredmény esetén aktívak. Félbeszakadt válasz nem jelenik meg kész exportként.
- Hiba esetén a beillesztett kódok megmaradnak, és a felhasználó indíthat új próbát. Bizonytalan kimenetelű AI-kérést nem küldünk újra automatikusan.
- Forrásmódosítás után a korábbi eredmény elavult jelzést kap. Új import vagy törlés nem keverheti össze az eltérő források eredményeit.

### 5. Ellenőrzések

- Tesztek: kötelező négy forrás, 5000 soros CSS sértetlen továbbítása, túlméretes bemenet, token kizárása, HTML–CSS fájlkapcsolat, hibás vagy hiányos modellválasz, forrásváltozás és leállítás utáni késői válasz kezelése.
- Böngészőellenőrzés: sikeres import után megjelenő mezők, nagy CSS beillesztése, generálási állapotok, hiba és újrapróbálás, másolás, mindkét valódi fájlletöltés, keskeny képernyőn használható felület.
- Az automatikus tesztek ellenőrzött AI-válaszokkal futnak; egy élő próba a jóváhagyott AI-használattal ellenőrzi az összekapcsolást. A készre jelentés megkülönbözteti a szimulált és az élő ellenőrzést.
- A meglévő Figma-export tesztjei továbbra is lefutnak, beleértve a referenciafájl egyezését.

## Technikai részletek

- A meglévő TanStack Start alkalmazásba illeszkedő, külön kódgeneráló felületi egység készül, a Figma-import logikájának átírása nélkül.
- Az AI-hívások kizárólag szerveroldalon futnak a `@lovable.dev/ai-gateway` SDK-val. A megvalósításkor ellenőrizzük az elérhető modelleket, és az alapértelmezett szövegmodellt használjuk: `openai/gpt-6.1-sol`, Responses felület.
- A modell típusait a hivatalos SDK parancsával generáljuk. A válasz szerkezete külön HTML-, CSS- és figyelmeztetésmezőkből áll, szerveroldali ellenőrzéssel.
- A hosszú választ folyamatosan fogadjuk; nincs időzítővel megszakított AI-hívás. Megszakítást csak a felhasználó leállítása kezdeményezhet; ez nem garantálja a távoli feldolgozás vagy a díjazás megszűnését.
- Az AI-kulcs nem kerül a böngészőbe. A kérés kizárólag a négy forrást és a szükséges generálási beállításokat tartalmazza; nem a teljes importűrlap állapotát.
- A bemenetet és a választ nem futtatjuk JavaScriptként, és nem illesztjük végrehajtható HTML-ként az alkalmazásba. Az eredmény elsőként szöveges kódnézetben jelenik meg.
- Az első változatban nincs fiók, automatikus mentés vagy előzménytár. A mezők az aktuális megnyitott oldalon maradnak meg; oldalfrissítéskor elvesznek. Tartós tárolás nem része ennek a tervnek.
- A letöltések a meglévő fájlküldési segédet használják, közvetlen felhasználói kattintásra.

## Nem része ennek a változatnak

- A Figma-export lecserélése vagy módosítása.
- Visszaírás a Figmába.
- React-alkalmazás vagy külön JavaScript-fájl generálása.
- Automatikus publikálás, fiókok, mentett projektek és előzmények.