# Blind märkning av 48 stycken

Alla etiketter som verktyget hittills har mätts mot är satta av AI-bedömare. Det här arket är till för att en människa ska göra samma bedömning på ett litet urval, utan att se vad AI-bedömarna eller verktyget kom fram till. Efteråt går det att säga två saker som inte går att säga i dag: hur överens du och AI-bedömarna är, och hur bra verktygets flaggor är när dina etiketter är facit.

Urvalet är 48 stycken ur testmängden test5, hälften på svenska och hälften på engelska. Räkna med ungefär en timme.

## Innan du börjar

För att märkningen ska vara blind:

- Öppna inte `prototype/eval/test5.json` eller filerna i `prototype/eval/annotations/`.
- Kör inte verktyget på styckena innan du är klar.
- Märk ensam, och fråga inte en AI om enskilda stycken.

Läs gärna om kategorierna nedan så många gånger du vill medan du arbetar.

## Så gör du

Öppna `labelling/kodark.html` i en webbläsare (dubbelklicka på filen). Sidan visar ett stycke i taget. Kryssa de kategorier som gäller, eller ingen, och gå vidare med knappen ”Klar med stycket, nästa”. Svaren sparas i webbläsaren, så du kan stänga sidan och fortsätta senare på samma dator. När alla 48 är bedömda väljer du ”Exportera svaren som CSV” och lägger filen `kodark-ifyllt.csv` i mappen `labelling/`.

Om du hellre arbetar i Numbers eller Excel kan du fylla i `labelling/kodark.csv` direkt. Skriv x i kolumnen för varje kategori som gäller och x i kolumnen `klar` när stycket är bedömt, även när det inte fick någon kategori. Spara som CSV med namnet `kodark-ifyllt.csv`.

## Vad en etikett betyder

Du sätter en kategori när en granskare på allvar skulle vilja ställa kategorins fråga om just det här stycket. En etikett betyder aldrig att något är fel i dokumentet.

Bedöm bara det som står i stycket. Du ser inte resten av dokumentet, och det gjorde inte AI-bedömarna heller. Ett stycke kan få flera kategorier. Många stycken får ingen, och det är ett lika riktigt svar som en etikett.

Den viktigaste regeln gäller omnämnanden. Ett stycke som bara nämner automatisering, en algoritm, en modell eller AI får ingen etikett för transparens eller mänsklig kontroll för den sakens skull. Det krävs att stycket också säger något om vad berörda får veta, eller om att en människa granskar, rättar eller kan ändra utfallet. Samma tanke gäller de andra kategorierna: att ordet ”personuppgifter” eller ”säkerhet” förekommer räcker inte, stycket ska handla om saken.

## Kategorierna

**Transparens.** Om berörda kan få veta att ett verktyg används, vad det gör och på vilken grund ett beslut fattades. Hit hör skyldighet att informera eller underrätta om ett beslut, förklaringar och skäl, dokumentation som gör det möjligt att följa hur ett beslut kom till, sekretess, affärshemligheter och undantag som begränsar vad människor får veta. Hit hör inte ett rent konstaterande att ett verktyg används, eller en teknisk beskrivning som inte säger något om vem som kan ta del av den.

**Ansvarsskyldighet.** Vem som ansvarar för verktyget, dess resultat och dess fel. Hit hör utpekat eller oklart ansvar, leverantörer och underleverantörer, delegering och kritik om vem som svarar för ett fel. Hit hör inte en myndighet som bara nämns som avsändare av texten.

**Diskriminering.** Om vissa grupper kan behandlas sämre, direkt eller genom uppgifter som hänger ihop med en skyddad grund. Hit hör riskpoäng och profilering som sorterar människor, diskrimineringsgrunderna, uppgifter som postnummer eller språk när de fungerar som ersättning för en grund, snedvridning och ojämna utfall. Hit hör inte likabehandling som nämns som mål utan något kriterium.

**Integritet.** Hur personuppgifter samlas in, samkörs, lagras och delas. Hit hör personuppgifter och känsliga uppgifter, samkörning av register, lagring och gallring, utlämnande, övervakning, rättslig grund och de registrerades rättigheter. Hit hör inte ett stycke som bara nämner dataskyddsförordningen utan att några personuppgifter står på spel.

**Möjlighet att ifrågasätta.** Om den enskilde kan förstå, ifrågasätta och överklaga ett beslut. Hit hör överklagande, klagomål, invändning, omprövning, motivering av beslut och sådant som i praktiken hindrar någon från att använda de vägarna. Hit hör inte en intern uppföljning av verktyget som den enskilde inte kan använda.

**Mänsklig kontroll.** Om en person med verkligt mandat granskar verktygets resultat innan det påverkar någon. Hit hör manuell granskning, kontroll, rättelse och godkännande, begränsningar i vad en handläggare får göra åt ett fel och utfall som når den enskilde utan något mänskligt steg. Hit hör inte ett rent konstaterande att beslut fattas eller får fattas automatiserat.

**Säkerhet.** Skydd av system och data mot obehörig åtkomst, förlust eller manipulation. Hit hör behörigheter, intrång, kryptering, drift hos en leverantör eller i molnet, loggning, incidenter och uppgifter som läcker till en extern tjänst. Hit hör inte säkerhet i betydelsen rikets eller allmänhetens säkerhet.

**Missbruk.** Användning av verktyget eller dess data utöver det ursprungliga ändamålet, eller på sätt som kan skada. Hit hör vidareanvändning för nya ändamål, ändamålsglidning, utvidgning till nya områden, ändamålsbegränsning och kontroll mot fusk som används som sanktion. Hit hör inte en ren beskrivning av verktygets enda ändamål.

Samma definitioner, med gränsfall, finns på engelska i `docs/annotation-guide.md`. Det är den guiden AI-bedömarna arbetade efter.

## När du tvekar

Bestäm dig ändå, åt det håll du lutar, och skriv ett par ord i kommentarsfältet. Gränsfallen är det mest intressanta resultatet av hela övningen, så ändra inte i efterhand för att bli mer konsekvent.

## När du är klar

Kör det här i projektmappen:

```
npm run labelling:score
```

Skriptet läser `labelling/kodark-ifyllt.csv` och skriver ut tre saker:

1. Hur överens du och AI-bedömarna är, per kategori och sammanlagt, mätt med Cohens kappa. Kappa är 1 när två bedömare alltid är överens och 0 när de inte är mer överens än slumpen skulle ge. Med 48 stycken har de enskilda kategorierna bara några få etiketter var, så det är det sammanlagda värdet som säger något.
2. Verktygets precision och täckning på de 48 styckena, räknat två gånger: mot dina etiketter och mot AI-bedömarnas. Skillnaden mellan de två visar hur mycket valet av facit betyder.
3. De stycken där du och AI-bedömarna satte olika etiketter, med dina kommentarer.

Urvalet är draget så att alla åtta kategorier finns med och så att hälften av styckena saknar AI-etikett. Siffrorna går därför inte att jämföra rakt av med tabellen för hela test5 på utvärderingssidan. Jämför verktyget mot dig med verktyget mot AI-bedömarna, på samma 48 stycken.

Resultatet hör hemma i README och på utvärderingssidan, med antalet stycken utskrivet bredvid varje siffra.
