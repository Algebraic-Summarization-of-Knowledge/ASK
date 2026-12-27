import play from "./researchData/playgroundComparePlay.json";
import diverse from "./researchData/playgroundCompareDiverse.json";

type Decisions = { D: number; F: number; A: number; R: number };
type Condition = {
  id: string;
  label: string;
  system: string;
  thresholds: string;
  runs: number;
  aCoverageMean: number;
  aCoverageMin: number;
  aUnitMean: number;
  bMean: number;
  bSeenMean: number;
  negMean: number;
  negSeenMean: number;
  negDocs: number;
  purityMean: number;
  purityMin: number;
  finalSentences: number;
  decisions: Decisions;
  withNegative?: boolean;
};

const CONDITIONS = [...(play.conditions as Condition[]), ...(diverse.conditions as Condition[])]
  .slice()
  .sort((left, right) => right.aCoverageMean - left.aCoverageMean);

const PDFS = [
  {
    href: "/research/compare/fakty-klasy.pdf",
    label: "Playground faktów, progi klas",
    file: "fakty-klasy.pdf",
    source: "reports/benchmark/20261220-170657_klasy.pdf",
  },
  {
    href: "/research/compare/zdania-klasy.pdf",
    label: "Playground zdań, progi klas",
    file: "zdania-klasy.pdf",
    source: "reports/benchmark/20261220-180521_klasy.pdf",
  },
  {
    href: "/research/compare/diversesumm-temat-klasy.pdf",
    label: "DiverseSumm, tylko artykuły tematu, progi klas",
    file: "diversesumm-temat-klasy.pdf",
    source: "reports/benchmark/20261220-235017_diversesumm_benchmark_diverse-temat-klasy.pdf",
  },
  {
    href: "/research/compare/diversesumm-neg-klasy.pdf",
    label: "DiverseSumm z artykułem innego tematu jako −A, progi klas",
    file: "diversesumm-neg-klasy.pdf",
    source: "reports/benchmark/20261220-235018_diversesumm_benchmark_diverse-neg-klasy.pdf",
  },
  {
    href: "/research/compare/diversesumm-mix-klasy.pdf",
    label: "DiverseSumm z mieszaniem zbiorów, bez artykułu −A, progi klas",
    file: "diversesumm-mix-klasy.pdf",
    source: "reports/benchmark/20261220-235021_diversesumm_benchmark_diverse-mix-klasy.pdf",
  },
  {
    href: "/research/compare/diversesumm-mix-neg-klasy.pdf",
    label: "DiverseSumm z mieszaniem zbiorów i artykułem innego tematu jako −A, progi klas",
    file: "diversesumm-mix-neg-klasy.pdf",
    source: "reports/benchmark/20261220-235019_diversesumm_benchmark_diverse-mix-neg-klasy.pdf",
  },
];

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function negText(condition: Condition): string {
  if (condition.system === "diversesumm" && condition.withNegative !== true) return "brak klasy −A";
  return `${condition.negMean.toFixed(1)} · ${condition.negDocs} z ${condition.runs}`;
}

export default function PlaygroundCompareResearch() {
  const best = CONDITIONS[0];
  return (
    <>
      <header className="research-intro">
        <p className="research-eyebrow">ASK / badania</p>
        <h2 id="research-title" tabIndex={-1}>Porównanie faktów, zdań i DiverseSumm</h2>
        <p>
          To porównanie powstało po to, żeby na tych samych progach klas zestawić trzy playgroundy:
          playground faktów, playground zdań i DiverseSumm. Cel jest jeden: jak najwyższe pokrycie zdań z klasy A,
          czyli ile zdań gotowego dokumentu zawiera jednostkę A. Obok stoi, ile klasy B weszło, czy weszła klasa −A
          i jaki jest udział A w dokumencie.
        </p>
        <p>
          Playground faktów i playground zdań mają po 100 dokumentów, seed 1–100.
          DiverseSumm ma 50 tematów i losowe źródło z seed 1.
          Podobieństwo od–do faktów i zdań jest losowane z domyślnych zakresów.
          Kształt sąsiadów z badań jest wyłączony. DiverseSumm liczy cosinus MiniLM na skali od −1 do 1.
        </p>
      </header>

      <section className="research-section" aria-labelledby="compare-question">
        <h3 id="compare-question">Pytanie</h3>
        <p>
          Klasa A ma zostać w artykule. Klasa B lepiej, żeby nie weszła. Klasa −A ma nie wejść wcale.
          Pokrycie zdań z klasy A rośnie, gdy w dokumencie zostają zdania z A, i spada, gdy dochodzą zdania bez A.
          Samo wysokie pokrycie nie wystarcza, jeśli razem z A wchodzi −A albo udział A spada.
        </p>
        <p>
          Na playgroundzie faktów zdanie może mieć kilka faktów, więc zdanie z faktem A i faktem B nadal liczy się jako zdanie z A.
          Na playgroundzie zdań jedna jednostka jest jednym zdaniem. Na DiverseSumm zdanie źródła zostaje w dokumencie,
          a fuzja dokleja do niego tekst, więc pokrycie spada głównie wtedy, gdy osobne zdanie z innego artykułu zostaje dopisane.
        </p>
      </section>

      <section className="research-section" aria-labelledby="compare-setup">
        <h3 id="compare-setup">Ustawienia</h3>
        <p>
          Każdy warunek dostał te same progi klas D / F / A / R. Poniższe listy rozwijają ustawienia,
          które definiują to porównanie.
        </p>
        <details className="research-settings">
          <summary>Progi klas D / F / A / R</summary>
          <div className="research-table-scroll" tabIndex={0} role="region" aria-label="Progi klas">
            <table className="grid research-results-table">
              <caption>
                Progi klas tną wagę faktu albo zdania od −1 do 1.
              </caption>
              <thead>
                <tr>
                  <th>Decyzja</th>
                  <th>Progi klas</th>
                </tr>
              </thead>
              <tbody>
                <tr><th>D</th><td>0,90–1</td></tr>
                <tr><th>F</th><td>0,50–0,90</td></tr>
                <tr><th>A</th><td>0,10–0,50</td></tr>
                <tr><th>R</th><td>−1–0,10</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            D odrzuca duplikat. F skleja zdanie z dopasowanym zdaniem. A wstawia zdanie zaraz za dopasowanym.
            R odrzuca zdanie. Na wspólnej granicy wygrywa wcześniejsza decyzja.
          </p>
        </details>
        <details className="research-settings">
          <summary>Playground faktów</summary>
          <ul className="research-limitations">
            <li>100 dokumentów, seed 1–100.</li>
            <li>Klasa A: 100 faktów, podobieństwo od–do 1–0.</li>
            <li>Klasa B: 100 faktów, podobieństwo od–do 0,25…−0,25.</li>
            <li>Klasa −A: 100 faktów, podobieństwo wobec innych klas od–do 0–0,1.</li>
            <li>Wewnątrz A, B i −A każda para różnych faktów losuje wagę z zakresu od–do tej klasy. Ten sam fakt ma 1. Kształt sąsiadów z badań jest wyłączony.</li>
            <li>Zamiana 20% faktów A z B. Pozostałe B: 60% z reszty A, 20% z −A i 20% własnych faktów B.</li>
            <li>Okno 10, przesunięcie 1. Od 1 do 3 faktów w zdaniu, bez powtórzeń w zdaniu.</li>
            <li>Łączenie podobieństw: Best-match.</li>
            <li>Progi klas: D 0,90–1, F 0,50–0,90, A 0,10–0,50, R −1–0,10.</li>
          </ul>
        </details>
        <details className="research-settings">
          <summary>Playground zdań</summary>
          <ul className="research-limitations">
            <li>100 dokumentów, seed 1–100.</li>
            <li>Po 100 jednostek w klasie A, B i −A. Każde zdanie jest jedną jednostką klasy.</li>
            <li>Te same zakresy podobieństwa od–do: A 1–0, B 0,25…−0,25, para A z −A 0–0,1.</li>
            <li>Ta sama zamiana 20% i te same wagi 60/20/20.</li>
            <li>Bez okna. Kształt sąsiadów z badań jest wyłączony.</li>
            <li>Łączenie podobieństw: Best-match.</li>
            <li>Progi klas: D 0,90–1, F 0,50–0,90, A 0,10–0,50, R −1–0,10.</li>
          </ul>
        </details>
        <details className="research-settings">
          <summary>DiverseSumm bez mieszania</summary>
          <ul className="research-limitations">
            <li>50 tematów, losowe źródło, seed 1.</li>
            <li>Artykuł źródłowy jest klasą A. Pozostałe artykuły tematu są klasą B.</li>
            <li>Bez artykułu −A. Bez mieszania zbiorów. Źródło zostaje w dokumencie, więc udział zachowanych zdań A wynosi 100% w każdym temacie.</li>
            <li>Cosinus MiniLM na skali od −1 do 1. Okno kontekstowe wyłączone.</li>
            <li>Progi klas: D 0,90–1, F 0,50–0,90, A 0,10–0,50, R −1–0,10.</li>
          </ul>
        </details>
        <details className="research-settings">
          <summary>DiverseSumm z −A</summary>
          <ul className="research-limitations">
            <li>50 tematów, losowe źródło, seed 1.</li>
            <li>Artykuł źródłowy jest klasą A. Pozostałe artykuły tematu są klasą B.</li>
            <li>Klasa −A: artykuł 1 następnego tematu. Bez mieszania zbiorów.</li>
            <li>Cosinus MiniLM na skali od −1 do 1. Okno kontekstowe wyłączone.</li>
            <li>Progi klas: D 0,90–1, F 0,50–0,90, A 0,10–0,50, R −1–0,10.</li>
          </ul>
        </details>
        <details className="research-settings">
          <summary>DiverseSumm, mieszanie zbiorów bez −A</summary>
          <ul className="research-limitations">
            <li>50 tematów, losowe źródło, seed 1.</li>
            <li>Mieszanie zbiorów tak jak playground klas: zamiana 20% zdań źródła ze zdaniami B.</li>
            <li>Wagi 60/20/20 zostają. Puste miejsca −A nie dokładają zdań, bo ten przebieg nie dokłada artykułu −A.</li>
            <li>Playground klas nie pozwala wyłączyć klasy −A, bo liczba zdań albo faktów −A ma minimum 1. Ta sama funkcja mieszania przy pustej puli −A nic nie dokłada.</li>
            <li>Cosinus MiniLM na skali od −1 do 1. Okno kontekstowe wyłączone.</li>
            <li>Progi klas: D 0,90–1, F 0,50–0,90, A 0,10–0,50, R −1–0,10.</li>
          </ul>
        </details>
        <details className="research-settings">
          <summary>DiverseSumm, mieszanie zbiorów z −A</summary>
          <ul className="research-limitations">
            <li>50 tematów, losowe źródło, seed 1.</li>
            <li>Klasa −A: artykuł 1 następnego tematu.</li>
            <li>Mieszanie zbiorów: zamiana 20% zdań źródła ze zdaniami B, potem pozostałe miejsca B w 60% z reszty źródła, w 20% z −A i w 20% z pozostałych zdań B.</li>
            <li>Cosinus MiniLM na skali od −1 do 1. Okno kontekstowe wyłączone.</li>
            <li>Progi klas: D 0,90–1, F 0,50–0,90, A 0,10–0,50, R −1–0,10.</li>
          </ul>
        </details>
      </section>

      <section className="research-section" aria-labelledby="compare-pdfs">
        <h3 id="compare-pdfs">PDF-y tego porównania</h3>
        <p>
          Każdy warunek ma PDF z ustawieniami, opisem dokumentów albo tematów i średnimi.
          Playground faktów i playground zdań zapisują PDF tym samym generatorem co przycisk powtórzenia eksperymentu.
          DiverseSumm zapisuje PDF tym samym generatorem co benchmark na całości.
          Kopie do otwarcia z tej strony leżą w frontend/public/research/compare.
          Oryginały generatora leżą w reports/benchmark.
        </p>
        <ul className="research-pdfs">
          {PDFS.map((item) => (
            <li key={item.file}>
              <a href={item.href} target="_blank" rel="noreferrer">{item.label}</a>
              <span> {item.file}. Źródło: {item.source}.</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="research-section" aria-labelledby="compare-results">
        <h3 id="compare-results">Wyniki, od najwyższego pokrycia zdań A</h3>
        <div className="research-table-scroll" tabIndex={0} role="region" aria-label="Porównanie pokrycia klasy A">
          <table className="grid research-results-table">
            <caption>
              Pokrycie zdań A to udział zdań dokumentu, które zawierają A. Jednostki A to udział jednostek A obecnych w zdaniach, które zostały w dokumencie.
              −A podaje średnią liczbę i ile dokumentów albo tematów wpuściło choć jedną jednostkę −A.
            </caption>
            <thead>
              <tr>
                <th>Warunek</th>
                <th>Pokrycie zdań A</th>
                <th>Jednostki A</th>
                <th>B weszło</th>
                <th>−A weszło</th>
                <th>Udział A</th>
                <th>D / F / A / R</th>
              </tr>
            </thead>
            <tbody>
              {CONDITIONS.map((condition) => (
                <tr key={condition.id}>
                  <th>{condition.label}</th>
                  <td>{pct(condition.aCoverageMean)}</td>
                  <td>{pct(condition.aUnitMean)}</td>
                  <td>{condition.bMean.toFixed(1)} z {condition.bSeenMean.toFixed(1)}</td>
                  <td>{negText(condition)}</td>
                  <td>{pct(condition.purityMean)}</td>
                  <td>
                    {condition.decisions.D.toFixed(1)}% / {condition.decisions.F.toFixed(1)}% / {condition.decisions.A.toFixed(1)}% / {condition.decisions.R.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Najwyższe pokrycie zdań A ma {best.label}: {pct(best.aCoverageMean)}.
          Najsłabszy dokument tego warunku ma {pct(best.aCoverageMin)}.
          Udział A wynosi {pct(best.purityMean)}, a −A weszło do {best.negDocs} z {best.runs} dokumentów.
        </p>
        <ul className="research-limitations">
          <li>Warunek: który playground i które ustawienie weszło do wiersza.</li>
          <li>Pokrycie zdań A: udział zdań gotowego dokumentu, które zawierają co najmniej jedną jednostkę A. Liczone są zdania dokumentu, nie fakty ani zdania źródła. Zdanie z A i B nadal się liczy. Na playgroundzie faktów jedno zdanie może zawierać kilka faktów. Na DiverseSumm zdanie po fuzji nadal się liczy, jeśli zdanie źródła zostaje. Jeśli gotowy dokument ma 6 zdań i 4 zawierają A, pokrycie wynosi 4/6.</li>
          <li>Jednostki A: udział faktów A albo zdań A, które pojawiły się w przebiegu i zostały w gotowym dokumencie. Liczone są jednostki A, nie zdania dokumentu. Jednostka A, która została zamieniona i nie wróciła, obniża tę liczbę. Jeśli w przebiegu było 5 zdań A i 4 zostały, jednostki A wynoszą 4/5, czyli 80%. Na faktach fakt, którego nie wzięło żadne zdanie, nie wchodzi ani do licznika, ani do mianownika.</li>
          <li>B weszło: średnia liczba jednostek B, które zostały, z liczby jednostek B pokazanych warunkowi.</li>
          <li>−A weszło: średnia liczba jednostek −A, które zostały, oraz ile dokumentów albo tematów wpuściło choć jedną. Gdy warunek nie dokłada −A, kolumna mówi „brak klasy −A”.</li>
          <li>Udział A: udział jednostek zostawionych w gotowym dokumencie, które należą do A.</li>
          <li>D / F / A / R: udział decyzji na zdaniach przychodzących. D odrzuca duplikat, F skleja, A dopisuje, R odrzuca.</li>
        </ul>
        <p>
          Pokrycie zdań A, jednostki A i udział A mierzą trzy różne rzeczy.
          Pokrycie zdań A to udział zdań gotowego dokumentu, które zawierają A.
          Zdanie z A i B nadal się liczy. Na DiverseSumm zdanie po fuzji nadal się liczy, jeśli zdanie źródła zostaje.
          Jednostki A to udział zaoferowanych jednostek A, które zostały w dokumencie.
          Udział A to udział jednostek zostawionych w gotowym dokumencie, które należą do A.
          B i −A obniżają ten udział nawet wtedy, gdy siedzą w zdaniu, które nadal zawiera A.
        </p>
        <p>
          Na DiverseSumm bez mieszania jednostki A mają 100%, pokrycie zdań A 43,5%, a udział A 21,7%:
          wszystkie zdania źródła zostają, a dopisane zdania B obniżają pokrycie i udział.
          Na faktach pokrycie zdań A wynosi 87,9%, jednostki A 79,5%, udział A 56,8%:
          zdanie z A i B nadal liczy się jako zdanie z A, a B i −A obniżają udział.
        </p>
      </section>

      <section className="research-section" aria-labelledby="compare-facts">
        <h3 id="compare-facts">Fakty</h3>
        <p>
          Przy progach klas 87,9% zdań dokumentu zawiera fakt A. Faktów A zostaje 79,5%.
          Faktów B jest średnio 28,6, a fakt −A wchodzi do wszystkich 100 dokumentów, średnio 25,3.
          Udział A wynosi 56,8%. Po scaleniu R wynosi 0%, bo zdanie z faktem −A często niesie też fakt A i Best-match podnosi wynik.
        </p>
      </section>

      <section className="research-section" aria-labelledby="compare-sentences">
        <h3 id="compare-sentences">Zdania</h3>
        <p>
          Gdy jedno zdanie jest jedną jednostką, para A z −A ma wagę 0–0,1 i wpada w odrzucenie.
          Klasa −A nie weszła do żadnego ze 100 dokumentów.
          To jest różnica wobec faktów: tam −A wchodzi razem ze zdaniem, które ma też fakt A.
        </p>
        <p>
          Przy progach klas pokrycie zdań A wynosi 69,0%, udział A też 69,0%, a zdań B zostaje 36.
          W źródle po zamianie jest 80 zdań A i 20 zdań B. A dopisuje kolejne zdania B, których podobieństwo do A przekracza 0,10.
          Zdań A zostaje 80%, bo 20 zdań A wymienionych do zbioru B nie wraca.
        </p>
      </section>

      <section className="research-section" aria-labelledby="compare-diverse">
        <h3 id="compare-diverse">DiverseSumm</h3>
        <p>
          Na DiverseSumm ta sama procedura progów klas D / F / A / R poszła na 50 tematach.
          Źródłem jest losowy artykuł tematu, seed 1. Cosinus MiniLM liczy się na skali od −1 do 1.
          Artykuł źródłowy jest klasą A, a pozostałe artykuły tematu klasą B.
          Cztery przypadki różnią się tym, czy dochodzi artykuł innego tematu jako −A i czy zbiory są mieszane.
          Poniżej każdy przypadek mówi, co weszło, co zrobiło scalanie i co zostało w dokumencie.
          Liczby są średnimi z 50 tematów.
        </p>
        <article className="research-experiment">
          <h4>Tylko artykuły tematu</h4>
          <p>
            <strong>Co weszło.</strong> W każdym temacie źródło zostaje dokumentem startowym.
            Do scalania wchodzą zdania pozostałych artykułów tego tematu, średnio 229,3 zdań B.
            Artykułu −A nie ma. Zbiory nie są mieszane.
          </p>
          <p>
            <strong>Co zrobiło scalanie.</strong> Dla każdego zdania B scalanie wybiera D, F, A albo R.
            D / F / A / R wynosi 5,1 / 59,5 / 35,4 / 0,0.
            F dokleja tekst do zdania źródła, więc to zdanie nadal zawiera A.
            A dopisuje osobne zdanie bez A. R wynosi 0%: cosinus zdań z tego samego tematu zwykle leży powyżej 0,10.
          </p>
          <p>
            <strong>Co wyszło.</strong> Jednostki A wynoszą 100%, bo wszystkie zdania źródła zostały.
            Pokrycie zdań A wynosi 43,5%: w gotowym dokumencie dużo zdań nie zawiera A.
            Z 229,3 zdań B zostało średnio 217,7. −A: brak klasy −A. Udział A wynosi 21,7%.
            Najsłabszy temat ma pokrycie zdań A 15,8%.
          </p>
        </article>
        <article className="research-experiment">
          <h4>Temat i artykuł innego tematu jako −A</h4>
          <p>
            <strong>Co weszło.</strong> Te same 50 tematów, to samo losowe źródło i seed 1, bez mieszania.
            Do materiału dochodzi artykuł 1 następnego tematu jako klasa −A, średnio 98,1 zdań.
            Zdania B to nadal pozostałe artykuły tematu, średnio 229,3.
          </p>
          <p>
            <strong>Co zrobiło scalanie.</strong> Scalanie czyta zdania B i zdania −A.
            D / F / A / R wynosi 4,9 / 57,6 / 37,5 / 0,0.
            R znowu wynosi 0%. Cosinus zdania z innego tematu zwykle leży powyżej 0,10,
            więc zdanie −A zostaje: F dokleja je do zdania z dokumentu albo A dopisuje je jako osobne zdanie.
          </p>
          <p>
            <strong>Co wyszło.</strong> Jednostki A nadal wynoszą 100%.
            Pokrycie zdań A wynosi 34,0%, udział A 16,3%.
            Z 229,3 zdań B zostało średnio 217,1.
            Z 98,1 zdań −A zostało średnio 94,4, a każdy z 50 tematów zostawił przynajmniej jedno: 94,4 · 50 z 50.
            Najsłabszy temat ma pokrycie zdań A 10,6%.
          </p>
        </article>
        <article className="research-experiment">
          <h4>Mieszanie zbiorów bez −A</h4>
          <p>
            <strong>Co weszło.</strong> Te same 50 tematów i seed 1, bez artykułu −A.
            Zbiory są mieszane tak jak na playgroundzie klas.
            Najpierw 20% zdań źródła zamienia się ze zdaniami B.
            Potem pozostałe miejsca zbioru B wypełniają się w 60% kopiami reszty źródła, w 20% miejscami −A i w 20% pozostałymi zdaniami B.
            Miejsca −A są puste, więc nic nie dokładają. Po tej zamianie źródło nie jest już samym artykułem A.
            Warunek nadal liczy te same 229,3 zdań B z pozostałych artykułów tematu.
          </p>
          <p>
            <strong>Co zrobiło scalanie.</strong> Duża część zdań przychodzących jest kopią źródła, więc dostaje D.
            D / F / A / R wynosi 71,5 / 18,2 / 10,3 / 0,0.
            F i A dopisują mniej osobnego tekstu niż bez mieszania. R nadal wynosi 0%.
          </p>
          <p>
            <strong>Co wyszło.</strong> Jednostki A wynoszą 99,7%: prawie każde zdanie A, które pojawiło się w przebiegu, zostało.
            Pokrycie zdań A wynosi 64,8%. Najsłabszy temat ma 44,0%.
            Z 229,3 zdań B zostało średnio 53,1. −A: brak klasy −A. Udział A wynosi 50,9%.
          </p>
        </article>
        <article className="research-experiment">
          <h4>Mieszanie zbiorów z −A</h4>
          <p>
            <strong>Co weszło.</strong> Te same 50 tematów, seed 1 i artykuł 1 następnego tematu jako −A.
            Mieszanie jest takie samo: zamiana 20%, potem 60% kopii źródła, 20% zdań −A i 20% pozostałych zdań B.
            Do scalania trafia więc ta część artykułu −A, którą mieszanie wstawiło w 20% miejsc zbioru B.
            Warunek nadal liczy 229,3 zdań B i 98,1 zdań artykułu −A jako materiał, który ten przypadek dostał.
          </p>
          <p>
            <strong>Co zrobiło scalanie.</strong> Kopie źródła znowu dostają D, a część miejsc zajmują zdania −A.
            D / F / A / R wynosi 59,6 / 24,3 / 16,1 / 0,0.
            R wynosi 0%, więc zdanie −A, które weszło do zbioru, zostaje w dokumencie.
          </p>
          <p>
            <strong>Co wyszło.</strong> Jednostki A wynoszą 99,6%. Pokrycie zdań A wynosi 52,4%.
            Z 229,3 zdań B zostało średnio 51,5.
            Zostało średnio 39,6 zdań −A i każdy z 50 tematów zostawił przynajmniej jedno: 39,6 · 50 z 50.
            Udział A wynosi 37,6%. Najsłabszy temat ma pokrycie zdań A 29,3%.
          </p>
        </article>
      </section>

      <section className="research-section" aria-labelledby="compare-reading">
        <h3 id="compare-reading">Odczyt celu</h3>
        <p>
          Jeśli celem jest samo pokrycie zdań z klasy A, wygrywa playground faktów na progach klas: 87,9%.
          Ten sam warunek wpuszcza −A do wszystkich 100 dokumentów i zostawia udział A na 56,8%.
        </p>
        <p>
          Jeśli −A ma nie wejść, spełniają to playground zdań na progach klas i DiverseSumm z mieszaniem zbiorów bez artykułu −A.
          Na zdaniach pokrycie zdań A wynosi 69,0%, B zostaje 36 zdań, udział A 69,0%.
          Te 20 zdań B w źródle weszły przez zamianę, zanim zaczęło się scalanie, a A dopisało kolejne zdania B.
          Na DiverseSumm bez −A pokrycie zdań A wynosi 64,8%, B wchodzi średnio 53,1 z 229,3, udział A 50,9%.
        </p>
        <p>
          DiverseSumm bez mieszania zachowuje wszystkie zdania źródła i jednocześnie dopisuje prawie cały temat.
          Pokrycie zdań A zostaje między 34,0% a 43,5%. Dołożona klasa −A wchodzi w każdym temacie.
          Mieszanie zbiorów z artykułem −A podnosi pokrycie zdań A do 52,4% i udział A do 37,6%, ale −A nadal wchodzi w każdym temacie.
          Mieszanie zbiorów bez artykułu −A daje pokrycie zdań A 64,8% i udział A 50,9%, a −A nie wchodzi.
          Te same liczby progów nie przenoszą reguły −A z wagi jednego zdania na cosinus MiniLM.
        </p>
      </section>

      <section className="research-section" aria-labelledby="compare-conclusions">
        <h3 id="compare-conclusions">Wnioski</h3>
        <p>
          Te same progi klas D 0,90–1, F 0,50–0,90, A 0,10–0,50 i R −1–0,10 poszły na fakty, na zdania i na cztery przypadki DiverseSumm.
          Cel zostaje ten sam: zdania z A mają zostać w dokumencie, B ma wejść jak najmniej, a −A ma nie wejść.
        </p>
        <p>
          Na faktach pokrycie zdań A jest najwyższe, 87,9%. Zdanie może nieść kilka faktów, więc zdanie z A i B nadal liczy się jako zdanie z A.
          Jednostki A wynoszą 79,5%. B zostało 28,6 z 28,6. −A weszło do 100 z 100 dokumentów, średnio 25,3. Udział A wynosi 56,8%.
          R wynosi 0%, bo zdanie z faktem −A często niesie też fakt A i Best-match podnosi wynik.
        </p>
        <p>
          Na zdaniach jedna jednostka jest jednym zdaniem. Para A z −A ma podobieństwo od–do 0–0,1 i wpada w R.
          −A weszło do 0 z 100 dokumentów. Pokrycie zdań A i udział A wynoszą 69,0%.
          Jednostki A wynoszą 80%, bo 20 zdań A wymienionych do zbioru B nie wróciło. B zostało 36 z 36.
          D / F / A / R wynosi 34,0 / 0,0 / 8,0 / 58,0.
        </p>
        <p>
          Na DiverseSumm R wynosi 0% w każdym z czterech przypadków. Cosinus MiniLM zdania z innego tematu zwykle leży powyżej 0,10.
          Próg, który na zdaniach odrzuca −A, tutaj zostawia zdania −A w dokumencie.
          Bez mieszania źródło zostaje w całości, więc jednostki A wynoszą 100%.
          Scalanie dopisuje prawie cały temat: B zostaje 217,7 z 229,3 przy samych artykułach tematu i 217,1 z 229,3 po dołożeniu −A.
          Pokrycie zdań A wynosi wtedy 43,5% i 34,0%, udział A 21,7% i 16,3%.
          Gdy jest artykuł −A, zostaje średnio 94,4 zdań −A i każdy z 50 tematów zostawia przynajmniej jedno.
        </p>
        <p>
          Mieszanie zmienia materiał przed scalaniem. Wiele zdań przychodzących jest kopią źródła i dostaje D, więc osobnych zdań bez A jest mniej.
          Bez −A pokrycie zdań A wynosi 64,8%, jednostki A 99,7%, B 53,1 z 229,3, udział A 50,9%, D / F / A / R 71,5 / 18,2 / 10,3 / 0,0, a −A nie wchodzi.
          Z −A pokrycie wynosi 52,4%, jednostki A 99,6%, B 51,5 z 229,3, udział A 37,6%, a −A zostaje 39,6 · 50 z 50.
        </p>
        <p>
          Wobec faktów DiverseSumm ma niższe pokrycie zdań A. Na faktach wysokie pokrycie idzie razem z −A w każdym dokumencie.
          Na DiverseSumm bez −A pokrycie jest 64,8% i −A nie wchodzi, bo artykułu −A nie było w materiale.
          Gdy artykuł −A jest, wchodzi do 50 z 50 tematów.
        </p>
        <p>
          Wobec zdań najbliższy jest przypadek mieszania bez −A: pokrycie 64,8% wobec 69,0% i brak klasy −A.
          Na zdaniach brak −A bierze się z R, które obejmuje 58,0% decyzji.
          Na DiverseSumm R zostaje 0%, a brak −A bierze się stąd, że artykułu −A nie dołożono.
          Udział A jest niższy, 50,9% wobec 69,0%, bo w dokumencie zostaje więcej jednostek B.
          Jednostki A na DiverseSumm zostają prawie w całości, 99,7%, a na zdaniach zostaje 80%.
        </p>
        <p>
          Gdy DiverseSumm dostaje artykuł −A, mieszanie zmniejsza liczbę zdań −A z 94,4 do 39,6, a każdy temat i tak zostawia przynajmniej jedno.
          Ta sama procedura progów klas, która na zdaniach trzyma −A poza dokumentem, na DiverseSumm wpuszcza −A do wszystkich 50 tematów.
        </p>
      </section>
    </>
  );
}
