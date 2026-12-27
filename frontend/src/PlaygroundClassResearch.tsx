import report from "./researchData/playgroundClassBenchmark.json";

type Decisions = {
  sourceSentences: number;
  incoming: number;
  finalSentences: number;
  maxFacts: number;
  maxFactsPeak: number;
  D: number;
  F: number;
  A: number;
  R: number;
};
type Condition = {
  id: string;
  label: string;
  runs: number;
  pdf: string;
  aCoverageMean: number;
  aFactMean: number;
  aFactMin: number;
  bMean: number;
  negMean: number;
  negDocs: number;
  purityMean: number;
  decisions: Decisions;
};

const CONDITIONS = report.conditions as Condition[];

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export default function PlaygroundClassResearch() {
  return (
    <>
      <header className="research-intro">
        <p className="research-eyebrow">ASK / badania</p>
        <h2 id="research-title" tabIndex={-1}>Playground klas na PDF-ach</h2>
        <p>
          To badanie mierzy zwykły playground klas A, B i −A. Podobieństwa są tu zadane modelem,
          a nie policzone z tekstu. Każdy warunek powtarza scalanie na 100 dokumentach.
          Ziarna losowania to 1, 2, …, 100. Wynik każdego warunku jest zapisany jako PDF
          z ustawieniami, opisem dokumentów i średnimi.
        </p>
        <p>
          Stałe ustawienia: po 100 faktów w klasie A, B i −A, zamiana 20% faktów A z B,
          pozostałe B wypełnione w 60% faktami A, w 20% faktami −A i w 20% własnymi faktami B,
          okno 10, od 1 do 3 faktów w zdaniu, Best-match. Zmienia się sposób podobieństwa wewnątrz klasy
          albo zestaw progów. Przebiegi są z 20 grudnia 2026.
        </p>
      </header>

      <section className="research-section" aria-labelledby="class-pdf-question">
        <h3 id="class-pdf-question">Pytanie</h3>
        <p>
          Playground klas ma zostawić fakty A, ograniczyć fakty B i nie wpuścić faktów −A.
          Sprawdzamy, czy obecne ustawienia to robią, co zmienia pas sąsiedztwa 0,47–0,38
          i czy progi z playgroundu DiverseSumm da się przenieść na tę skalę.
        </p>
        <p>
          Osobne badanie, Playground na PDF-ach DiverseSumm, liczy te same decyzje D, F, Add i R
          na prawdziwych zdaniach. Tu porównujemy oba odczyty.
        </p>
      </section>

      <section className="research-section" aria-labelledby="class-pdf-thresholds">
        <h3 id="class-pdf-thresholds">Progi klas i progi DiverseSumm</h3>
        <p>
          Oba zestawy dzielą podobieństwo na te same cztery decyzje. D odrzuca duplikat.
          F skleja zdanie z dopasowanym zdaniem. Add wstawia zdanie zaraz za dopasowanym.
          R odrzuca zdanie. Na wspólnej granicy wygrywa wcześniejsza decyzja.
        </p>
        <div className="research-table-scroll" tabIndex={0} role="region" aria-label="Progi klas i progi DiverseSumm">
          <table className="grid research-results-table">
            <caption>Progi klas tną wagę faktu od −1 do 1. Progi DiverseSumm tną cosinus zdania od −1 do 1.</caption>
            <thead>
              <tr>
                <th>Decyzja</th>
                <th>Progi klas</th>
                <th>Progi DiverseSumm</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>D</th>
                <td>0,90–1</td>
                <td>0,90–1</td>
              </tr>
              <tr>
                <th>F</th>
                <td>0,50–0,90</td>
                <td>0,55–0,90</td>
              </tr>
              <tr>
                <th>Add</th>
                <td>0,10–0,50</td>
                <td>0,28–0,55</td>
              </tr>
              <tr>
                <th>R</th>
                <td>−1–0,10</td>
                <td>0–0,28</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          Progi klas są domyślnymi cięciami playgroundu klas. Waga faktu może być ujemna,
          więc odrzucenie sięga do −1. Add zaczyna się od 0,10, a fuzja od 0,50.
        </p>
        <p>
          Progi DiverseSumm nie wyszły z badań Julii jako gotowe granice D, F, Add i R.
          Badanie odległości zdań mówi wprost, że tych progów nie wyznacza.
          Badanie okien kontekstowych daje próg θ około 0,22. To cięcie Youdena między tematem własnym i obcym,
          a nie granica decyzji scalania.
        </p>
        <p>
          Liczby DiverseSumm są punktem startowym na skali cosinusa MiniLM od −1 do 1.
          D od 0,90 jest przeniesione z progów klas i ma oznaczać prawie ten sam tekst.
          R kończy się na 0,28, trochę powyżej tła artykułu 0,263 z badania odległości zdań
          i powyżej θ około 0,22. Para poniżej 0,28 jest słabsza od zwykłego tła jednego artykułu.
          Add obejmuje 0,28–0,55. W tym pasie leży średnia sąsiadów 0,346 z badania Julii.
          Taka para może wejść jako osobne zdanie. F zaczyna się od 0,55, powyżej tej średniej sąsiadów.
        </p>
      </section>

      <section className="research-section" aria-labelledby="class-pdf-neighbors">
        <h3 id="class-pdf-neighbors">Skąd sąsiedzi 0,47 i dalej 0,38 oraz 0,70 i dalej 0,55</h3>
        <p>
          Badanie odległości zdań na DiverseSumm daje średni cosinus sąsiadów 0,346
          i średnią par z tego samego artykułu przy losowej kolejności 0,263.
          Nadwyżka sąsiadów nad tym tłem wynosi około 0,083. Spadek kończy się około 8. zdania.
          Dalej średnia zostaje przy tle tematu i nie schodzi do zera.
        </p>
        <p>
          Te cosinusy opisują całe zdania MiniLM. Waga faktu w playgroundzie klas jest inną wielkością.
          Z badania bierzemy kształt: ten sam fakt ma 1, sąsiedzi stoją wyżej,
          a od około 8. pozycji waga zostaje na podłodze. Wysokość pasa jest wyborem modelu.
          Badanie nie podaje ani 0,47, ani 0,38, ani 0,70, ani 0,55.
        </p>
        <p>
          Sąsiedzi 0,47 i dalej 0,38 mają szerokość 0,09, bliską nadwyżce 0,083.
          Cały pas leży wewnątrz Add klas, od 0,10 do 0,50, powyżej odrzucenia i poniżej fuzji od 0,50.
          Fakty jednej klasy zostają do siebie podobne, a para sąsiadów sama z siebie nie wchodzi w fuzję.
          Klasa −A dostaje ten sam pas. Pary −A z klasą A albo B losują się z zakresu 0–0,1.
        </p>
        <p>
          Sąsiedzi 0,70 i dalej 0,55 są kontrolą tej wysokości. Kształt spadku zostaje ten sam,
          a oba końce leżą w fuzji klas, od 0,50 do 0,90. Sąsiad 0,70 i dalszy fakt 0,55
          mogą więc skleić zdania, podczas gdy pas 0,47–0,38 zostaje w Add.
          Przebieg sprawdza, czy wynik klas zależy od tego, po której stronie granicy 0,50 leży pas.
        </p>
      </section>

      <section className="research-section" aria-labelledby="class-pdf-results">
        <h3 id="class-pdf-results">Cztery przebiegi po 100 dokumentów</h3>
        <div className="research-table-scroll" tabIndex={0} role="region" aria-label="Wyniki playgroundu klas">
          <table className="grid research-results-table">
            <caption>Średnie ze 100 dokumentów. Decyzje są udziałem zdań przychodzących.</caption>
            <thead>
              <tr>
                <th>Warunek</th>
                <th>Fakty A</th>
                <th>Fakty B</th>
                <th>Fakty −A</th>
                <th>Udział A</th>
                <th>D / F / Add / R</th>
                <th>Zdania na końcu</th>
                <th>Najdłuższe zdanie</th>
              </tr>
            </thead>
            <tbody>
              {CONDITIONS.map((condition) => (
                <tr key={condition.id}>
                  <th>{condition.label}</th>
                  <td>{pct(condition.aFactMean)}</td>
                  <td>{condition.bMean.toFixed(1)}</td>
                  <td>{condition.negMean.toFixed(1)}</td>
                  <td>{pct(condition.purityMean)}</td>
                  <td>
                    {condition.decisions.D.toFixed(1)}% / {condition.decisions.F.toFixed(1)}% / {condition.decisions.A.toFixed(1)}% / {condition.decisions.R.toFixed(1)}%
                  </td>
                  <td>{condition.decisions.finalSentences.toFixed(1)}</td>
                  <td>{condition.decisions.maxFacts.toFixed(1)} faktów</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="research-steps">
          {CONDITIONS.map((condition) => (
            <li key={condition.id}>
              <p>{condition.label}. PDF: reports/benchmark/{condition.pdf}.</p>
            </li>
          ))}
        </ul>
        <p>
          W każdym warunku fakt −A wszedł do wszystkich 100 dokumentów.
          Przy losowaniu od–do najsłabszy dokument zachował {pct(CONDITIONS[0].aFactMin)} faktów A.
          Przy pasie 0,47–0,38 najsłabszy dokument zachował {pct(CONDITIONS[1].aFactMin)} faktów A.
        </p>
      </section>

      <section className="research-section" aria-labelledby="class-pdf-reading">
        <h3 id="class-pdf-reading">Odczyt playgroundu klas</h3>
        <p>
          Domyślne losowanie od–do nie spełnia założenia klasy A. Średnio w dokumencie zostaje 79,5% faktów A,
          a udział klasy A spada do 56,8%. Para różnych faktów A może dostać wagę bliską zera,
          więc zdanie z samymi faktami A bywa odrzucone. Po scaleniu D obejmuje 86,3% zdań przychodzących,
          bo Best-match i waga 1 dla tego samego faktu łatwo przekraczają 0,90.
        </p>
        <p>
          Pas 0,47–0,38 podnosi pokrycie faktów A do 100,0%. Udział klasy A spada jednak do 43,2%,
          bo faktów −A jest średnio 88,3 zamiast 25,3 przy losowaniu. Fuzja rośnie z 11,4% do 58,4%.
          Najdłuższe zdanie ma średnio 54,9 faktu, wobec 33,6 przy losowaniu.
          Pas trzyma fakty A i jednocześnie wpuszcza prawie całą klasę −A.
        </p>
        <p>
          Przesunięcie pasa do 0,70–0,55 zostawia fakty A przy 99,8%, fakty B przy 28,2 i fakty −A przy 85,7.
          Udział A wynosi 43,8%. Same liczby faktów nie pokazują, czy pas 0,47–0,38 jest lepszy od wyższego pasa.
          Wysokość 0,47–0,38 wynika z miejsca w progach klas, między odrzuceniem i fuzją.
          Ten przebieg tej wysokości nie potwierdza jako jedynej działającej wartości.
        </p>
        <p>
          Fakt B zostaje na podobnym poziomie we wszystkich czterech warunkach, około 28–29.
          Na starcie około 57% zdań przychodzących ma R, bo para −A z A leży w zakresie 0–0,1.
          Po scaleniu R spada do 0% w każdym warunku. Gdy jeden fakt −A jest już w dokumencie,
          kolejne zdanie −A trafia w niego wagą sąsiadów, około 0,47, i wchodzi przez Add albo fuzję.
          Fakt −A wszedł do wszystkich 100 dokumentów.
        </p>
      </section>

      <section className="research-section" aria-labelledby="class-pdf-redundant">
        <h3 id="class-pdf-redundant">Czemu progi DiverseSumm wyglądają na redundantne</h3>
        <p>
          Oba zestawy progów są w tabeli powyżej. Progi DiverseSumm przesuwają cięcia,
          bo cosinus MiniLM leży na skali od −1 do 1 i rzadko schodzi w okolice zera.
        </p>
        <p>
          Na pełnych 50 tematach DiverseSumm, przy losowym źródle, scalanie dało D 5,4%, F 47,0%, Add 46,3% i R 1,3%.
          Po scaleniu prawie całe zdania dostały F albo Add. Cięcie 0,55 rozdziela te dwie decyzje.
          D i R opisują małą część zdań. Cztery nazwy zostają, a wynik niesie głównie jedna granica.
        </p>
        <p>
          Badanie odległości zdań też nie rozdziela tych etykiet. Sąsiedzi mają średnio 0,346,
          a tło artykułu 0,263. Średnia sąsiadów leży w Add DiverseSumm, 0,28–0,55.
          Z samego cosinusa sąsiada nie wynika, czy zdanie jest powtórzeniem, materiałem do fuzji,
          czy nowym zdaniem do dopisania.
        </p>
        <p>
          Przeniesienie progów DiverseSumm na playground klas, przy pasie 0,47–0,38, prawie nie zmienia wyniku:
          fakty A 100,0%, fakty B 28,6, fakty −A 88,3, udział A 43,2%. Po scaleniu R zostaje 0%.
          Wyższy próg odrzucenia działa na starcie, a potem zdanie −A trafia w fakt −A już obecny w dokumencie.
          Te same liczby progów znaczą co innego na wadze faktu i na cosinusie zdania.
        </p>
      </section>

      <section className="research-section" aria-labelledby="class-pdf-compare">
        <h3 id="class-pdf-compare">Porównanie z DiverseSumm</h3>
        <div className="research-table-scroll" tabIndex={0} role="region" aria-label="Porównanie klas i DiverseSumm">
          <table className="grid research-results-table">
            <caption>Klasyczny przebieg to pas 0,47–0,38 i progi klas. DiverseSumm to 50 tematów i losowe źródło.</caption>
            <thead>
              <tr>
                <th>Odczyt</th>
                <th>Playground klas</th>
                <th>DiverseSumm</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>Skala podobieństwa</th>
                <td>Waga faktu. Klasa B może być ujemna, pary z −A zostają od 0 w górę</td>
                <td>Cosinus zdania, od −1 do 1</td>
              </tr>
              <tr>
                <th>Odrzucone zdania</th>
                <td>0% po scaleniu, około 57% na starcie</td>
                <td>1,3%</td>
              </tr>
              <tr>
                <th>Fuzja</th>
                <td>58,4%</td>
                <td>47,0%</td>
              </tr>
              <tr>
                <th>Co wiadomo o negacji</th>
                <td>−A ma dodatni pas wewnątrz klasy i i tak wchodzi w każdym dokumencie</td>
                <td>Zdanie z innego artykułu zwykle zostaje przy dodatnim cosinusie tematu</td>
              </tr>
              <tr>
                <th>Czego liczby nie mówią</th>
                <td>Czy fuzja złożyła zdanie z 28 faktów w czytelną całość</td>
                <td>Czy sklejone zdanie nadal jest jednym zdaniem</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          Playground klas nadaje się do sprawdzenia reguły: fakt A ma zostać, fakt −A ma odpaść.
          Ten przebieg pokazuje, że reguła faktu −A nie działa, dopóki decyzja jest średnią zdania.
          DiverseSumm nadaje się do sprawdzenia, czy ta sama reguła zdania zostawia czytelny artykuł.
          Tam odrzucenie prawie nie pracuje, a fuzja składa zdania o wspólnym temacie, także wtedy,
          gdy mówią o nim z dwóch stron.
        </p>
      </section>

      <section className="research-section" aria-labelledby="class-pdf-next">
        <h3 id="class-pdf-next">Wnioski i następny pomiar</h3>
        <p>
          Przy obecnych progach klas pas sąsiedztwa zachowuje fakty A lepiej niż losowanie od 1 do 0.
          Ten sam pas wewnątrz −A wpuszcza jednak większość faktów −A, gdy pierwszy z nich już jest w dokumencie.
          Żaden z czterech warunków nie zatrzymał faktu −A przed dokumentem.
        </p>
        <p>
          Progi DiverseSumm są przesuniętą kopią tych samych czterech decyzji.
          Na pełnym korpusie dwie z nich, D i R, rozstrzygają mało zdań.
          Badanie sąsiedztwa zdań nie dostarcza osobnych granic dla D, F i Add.
        </p>
        <p>
          Następny pomiar na klasach powinien liczyć, ile zdań −A weszło dlatego, że w dokumencie
          był już fakt −A o wadze sąsiadów, a ile weszło w zdaniu mieszanym z faktami A.
          Następny pomiar na DiverseSumm powinien czytać PDF scalonego artykułu,
          a nie tylko udziały D, F, Add i R.
        </p>
        <p className="research-footnote">
          100 dokumentów na warunek pokazuje średnią tego modelu. Nie jest to próba z artykułów.
          Progi i wysokość pasa pozostają ustawieniami do dalszej zmiany.
        </p>
      </section>
    </>
  );
}
