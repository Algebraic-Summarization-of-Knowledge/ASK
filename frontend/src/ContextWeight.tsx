import { useEffect, useState, type ReactNode } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
type Row = { prev: number; lead: number; next: number; loss: number };

type Study = {
  prev: number;
  lead: number;
  next: number;
  loss: number;
  h1: boolean;
  h2: boolean;
  theta: number;
  tpr: number;
  fpr: number;
  positives: number;
  negatives: number;
  best: Row[];
};

type Trace = { lam: number; prev: number; lead: number; next: number; contrast: number; total: number };

type Channel = {
  name: string;
  marginal: number;
  conditional: number | null;
  both: number | null;
  gain: number;
  weight: number;
};

type FitChannel = {
  name: string;
  beta: number;
  drop: number;
  partial: number;
  shapley: number;
  weight: number;
};

type Compared = {
  prev: number;
  lead: number;
  next: number;
  h1: boolean;
  h2: boolean;
  theta: number;
  tpr: number;
  fpr: number;
  positives: number;
  negatives: number;
};

type FitStudy = Compared & {
  intercept: number;
  r2: number;
  channels: FitChannel[];
};

type BinnedChannel = {
  name: string;
  marginal: number;
  conditional: number | null;
  weight: number;
};

type BinnedStudy = Compared & {
  bin_count: number;
  channels: BinnedChannel[];
};

type Signal = {
  prev: number;
  lead: number;
  next: number;
  h1: boolean;
  h2: boolean;
  theta: number;
  tpr: number;
  fpr: number;
  positives: number;
  negatives: number;
  neighbors: number;
  sample: number;
  pairs_intra: number;
  pairs_inter: number;
  channels: Channel[];
};

type Scan = {
  step: number;
  points: number;
  windows: number;
  topics: number;
  lam: number;
  trace: Trace[];
  corner: Study;
  fit: Study;
  regularized: Study;
  around: Row[];
  regression: FitStudy;
  binned: BinnedStudy;
  signal: Signal;
};

function weight(value: number) {
  const text = value.toFixed(3);
  return text.endsWith("0") ? value.toFixed(2) : text;
}

function pct(value: number) {
  return Math.round(value * 100);
}

function bits(value: number | null) {
  return value == null ? "—" : value.toFixed(4);
}

function Hypothesis({ study }: { study: { h1: boolean; h2: boolean; prev: number; lead: number; next: number } }) {
  return (
    <>
      <p>
        <strong>Hipoteza 1, previous różne od next.</strong>{" "}
        {study.h1
          ? `Potwierdzona. Previous ${weight(study.prev)}, next ${weight(study.next)}.`
          : `Odrzucona. Previous ${weight(study.prev)}, next ${weight(study.next)}.`}
      </p>
      <p>
        <strong>Hipoteza 2, lead większy niż previous plus next.</strong>{" "}
        {study.h2
          ? `Potwierdzona. Lead ${weight(study.lead)} jest większy niż ${weight(study.prev + study.next)}.`
          : `Odrzucona. Lead ${weight(study.lead)}, previous plus next to ${weight(study.prev + study.next)}.`}
      </p>
    </>
  );
}

function Grid({ study }: { study: Study }) {
  return (
    <table className="grid summary">
      <thead>
        <tr>
          <th>previous</th>
          <th>lead</th>
          <th>next</th>
          <th>strata</th>
        </tr>
      </thead>
      <tbody>
        {study.best.map((row) => (
          <tr
            key={`${row.prev}-${row.lead}-${row.next}`}
            className={row.prev === study.prev && row.lead === study.lead && row.next === study.next ? "chosen" : ""}
          >
            <td>{weight(row.prev)}</td>
            <td>{weight(row.lead)}</td>
            <td>{weight(row.next)}</td>
            <td>{row.loss.toFixed(3)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Study({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="findings">
      <p>
        <strong>{title}</strong>
      </p>
      {children}
    </div>
  );
}

function Formula({ tex }: { tex: string }) {
  return (
    <div
      className="formula"
      dangerouslySetInnerHTML={{
        __html: katex.renderToString(tex, { displayMode: true, throwOnError: false, strict: "ignore" }),
      }}
    />
  );
}

export default function ContextWeight({ hidden = false }: { hidden?: boolean }) {
  const [scan, setScan] = useState<Scan | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/context-weight/result")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || data.error) {
          setErr(data.error || "Brak zapisanego wyniku.");
          return;
        }
        setScan(data);
      })
      .catch(() => setErr("Nie udało się wczytać wyniku."));
  }, []);

  return (
    <div className="panel wide" hidden={hidden}>
      {err && <p className="note">{err}</p>}
      {scan && (
        <>
          <p className="file-name">
            Wagi: previous {weight(scan.signal.prev)}, lead {weight(scan.signal.lead)}, next {weight(scan.signal.next)}.
            Próg θ {weight(scan.signal.theta)}.
          </p>
          <Study title="Zapis przed badaniami">
            <p>
              <strong>Wcześniejsza siatka.</strong> Lead szedł od 0,55 do 1,00 co 0,05. Previous i next nie były osobnymi
              parametrami: oba były równe (1 − lead) / 2. Przy każdej z tych dziesięciu wag 1-NN wskazywał zdanie w artykule
              źródłowym. „Zgodne z większością” znaczyło, że wskazany indeks jest taki sam jak indeks, który wygrał w
              największej liczbie tych wag. Pętla sprawdzała więc zgodę wagi z większością policzoną na tej samej osi i z
              góry wiązała sąsiadów. Wynik tamtego przebiegu to lead 0,78, previous 0,11, next 0,11. Nie dało się na nim
              sprawdzić, czy previous ma być inne niż next.
            </p>
            <p>
              <strong>Parametryzacja.</strong> Okno zapytania z artykułu A to trzy zdania (previous, lead, next). Okno
              kandydata z artykułu A′ to ta sama trójka. Brak sąsiada jest wektorem zerowym, więc jego kosinus wynosi 0.
              Wektory pochodzą z all-MiniLM-L6-v2, 384 wymiary, znormalizowane do długości 1, więc kosinus jest iloczynem
              skalarnym.
            </p>
            <p>
              f = w_prev · cos(prev, prev′) + w_lead · cos(lead, lead′) + w_next · cos(next, next′). Wagi leżą na trójkącie:
              każda jest nieujemna i suma wynosi 1. Krok {weight(scan.step)}, punktów {scan.points}. Zwycięzca to argmin
              straty na tej siatce.
            </p>
            <p>
              <strong>Hipotezy, te same w trzech badaniach.</strong> H1: czy previous różni się od next. H2: czy lead jest
              większy niż previous plus next.
            </p>
            <p>
              <strong>Pierwsza strata.</strong> Dla okna k i okien drugiego artykułu o tym samym wydarzeniu E(k) = |max f −
              1| + |min f|. Składnik z maksimum ciągnie do mocnego dopasowania. Składnik z minimum miał karać, gdy nawet
              najsłabsze zdanie drugiego artykułu zostaje podobne. Suma E po oknach jest dzielona przez liczbę okien. Przy
              stałej liczbie okien minimum sumy i minimum średniej wypadają w tym samym punkcie, a liczba w tabeli badania 1
              jest tą średnią. Badanie 2 wyrzuca minimum. Badanie 3 dokłada karę entropijną do straty z badania 2.
            </p>
          </Study>
          <Study title="Badanie 1. Kontrast wewnątrz tego samego artykułu">
            <p>
              <strong>Założenie.</strong> Wagi okna uczą się same, bez etykiet człowieka. W drugim artykule o tym samym
              wydarzeniu miało być zdanie bliźniacze, którego wynik dąży do 1, oraz zdania niepowiązane, których wynik dąży
              do 0.
            </p>
            <p>
              <strong>Metryka.</strong> To strata kontrastu, zapisana na potrzeby siatki wag. Mierzy odległość bezwzględną:
              najlepsze okno drugiego artykułu od wyniku 1 i najsłabsze okno tego samego artykułu od 0. Max i min biorą się
              z okien drugiego artykułu w tym samym temacie.
            </p>
            <Formula
              tex={String.raw`f = w_{\mathrm{prev}}\cos(\mathrm{prev},\mathrm{prev}') + w_{\mathrm{lead}}\cos(\mathrm{lead},\mathrm{lead}') + w_{\mathrm{next}}\cos(\mathrm{next},\mathrm{next}')`}
            />
            <Formula tex={String.raw`E(k) = \lvert \max_j f(k,j) - 1 \rvert + \lvert \min_j f(k,j) \rvert`} />
            <Formula tex={String.raw`L_1 = \frac{1}{N}\sum_k E(k)`} />
            <p>
              <strong>Czemu dalej.</strong> Minimum jest brane z artykułu o tym samym wydarzeniu. Leady z jednego newsa
              zostają podobne, więc ten składnik karze lead, a previous częściej dobija do zera. Wychodzi róg. Badanie 2
              bierze negatyw z obcego tematu.
            </p>
            <Grid study={scan.corner} />
            <p>
              <strong>Wniosek.</strong> Wygrało previous {weight(scan.corner.prev)}, lead {weight(scan.corner.lead)}, next{" "}
              {weight(scan.corner.next)}, strata {scan.corner.loss.toFixed(3)}. Leady z jednego newsa zostają do siebie
              podobne, więc składnik z minimum karze lead. Zdania poprzednie częściej schodzą w okolice zera, więc waga
              ucieka na previous. Wygrał róg, bo zdanie poprzednie łatwiej dobija do zera niż lead. Szukanie
              „niepowiązanego” zdania wewnątrz tego samego artykułu jest tu błędem. Negatyw musi pochodzić z innego tematu.
            </p>
            <Hypothesis study={scan.corner} />
          </Study>
          <Study title="Badanie 2. Kontrast z obcym tematem, bez kary">
            <p>
              <strong>Założenie.</strong> Minimum z tego samego artykułu odpada. Najlepsze dopasowanie liczy się w powiązanym
              temacie. Negatyw to średni moduł wyniku wobec okien z innego tematu. Korpus: {scan.topics} tematów,{" "}
              {scan.windows} okien.
            </p>
            <p>
              <strong>Metryka.</strong> To nadal średnia odległość bezwzględna. Pierwszy składnik ciągnie najlepsze
              dopasowanie w temacie do 1. Drugi ciągnie pary z obcego tematu do 0. Obcy temat to pierwszy artykuł następnego
              folderu na liście. Minimum z badania 1 tu nie wchodzi.
            </p>
            <Formula
              tex={String.raw`f = w_{\mathrm{prev}}\cos(\mathrm{prev},\mathrm{prev}') + w_{\mathrm{lead}}\cos(\mathrm{lead},\mathrm{lead}') + w_{\mathrm{next}}\cos(\mathrm{next},\mathrm{next}')`}
            />
            <Formula
              tex={String.raw`L_2 = \operatorname{mean}\lvert \max f - 1 \rvert + \operatorname{mean}\lvert f \rvert`}
            />
            <p>
              <strong>Czemu dalej.</strong> Cel jest liniowy na trójkącie wag i nie ma składnika, który odpycha od brzegu,
              więc minimum siada w wierzchołku. Sam lead rozdziela odległe tematy, a sąsiedzi ten rozdział rozmywają. Waga
              kontekstu spada do zera. Badanie 3 dokłada człon entropijny.
            </p>
            <Grid study={scan.fit} />
            <p>
              <strong>Wniosek.</strong> Wygrało previous {weight(scan.fit.prev)}, lead {weight(scan.fit.lead)}, next{" "}
              {weight(scan.fit.next)}, strata {scan.fit.loss.toFixed(3)}. Sam lead najlepiej rozdziela odległe tematy. Previous
              i next ten rozdział rozmywają, więc waga kontekstu spada do zera. Liniowa kombinacja na trójkącie, bez kary za
              brzeg, siada w wierzchołku. Żeby kontekst w ogóle wszedł do wag, trzeba kary, która odpycha od rogu.
            </p>
            <Hypothesis study={scan.fit} />
          </Study>
          <Study title="Badanie 3. Ta sama strata plus kara entropijna">
            <p>
              <strong>Założenie.</strong> Oznaczonego zbioru par nie ma, więc nie ma marży na parach poprawnych i fałszywych.
              Do straty z badania 2 dochodzi entropia wektora wag. λ idzie od 0,01 do 0,50. Bierzemy największe λ, przy którym
              wagi nie są w wierzchołku, a lead nadal waży więcej niż previous i next razem.
            </p>
            <p>
              <strong>Metryka.</strong> To L2 plus entropia Shannona wag. Suma w ln w wynosi 0 w wierzchołku (przyjmujemy 0 ln
              0 = 0) i około −1,099 w środku trójkąta, przy trzech równych wagach. Dokładanie jej do straty ściąga wynik z
              rogu. λ jest parametrem tej kary, a nie pomiarem kosinusów.
            </p>
            <Formula tex={String.raw`L_3 = L_2 + \lambda \sum_j w_j \ln w_j`} />
            <Formula
              tex={String.raw`\theta = \arg\max_{t} \big(\mathrm{TPR}(t) - \mathrm{FPR}(t)\big), \quad t \in [-1,1]`}
            />
            <p>
              θ jest progiem Youdena na gotowym wyniku f. Krok t wynosi 0,01. Powyżej progu zostają dopasowania w temacie
              (TPR) i pary z obcego tematu (FPR). Próg nie przesuwa wag.
            </p>
            <p>
              <strong>Czemu dalej.</strong> λ wybieramy z listy i tym wyborem przesuwamy wagi. Przy wybranym λ sam kontrast
              jest gorszy niż przy samym leadzie, a suma spada, bo entropia w środku jest ujemna. Wagi nie są odczytane z
              tego, ile każdy kosinus wnosi. Badanie 4 czyta nachylenia regresji, bez λ.
            </p>
            <table className="grid summary">
              <thead>
                <tr>
                  <th>λ</th>
                  <th>previous</th>
                  <th>lead</th>
                  <th>next</th>
                  <th>kontrast</th>
                  <th>razem</th>
                </tr>
              </thead>
              <tbody>
                {scan.trace.map((row) => (
                  <tr key={row.lam} className={row.lam === scan.lam ? "chosen" : ""}>
                    <td>{weight(row.lam)}</td>
                    <td>{weight(row.prev)}</td>
                    <td>{weight(row.lead)}</td>
                    <td>{weight(row.next)}</td>
                    <td>{row.contrast.toFixed(3)}</td>
                    <td>{row.total.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              <strong>Otoczenie punktu przy λ = {weight(scan.lam)}.</strong> Punkty siatki odległe o co najwyżej jeden krok.
              Strata w tabeli jest już z karą.
            </p>
            <table className="grid summary">
              <thead>
                <tr>
                  <th>previous</th>
                  <th>lead</th>
                  <th>next</th>
                  <th>strata</th>
                </tr>
              </thead>
              <tbody>
                {scan.around.map((row) => (
                  <tr
                    key={`${row.prev}-${row.lead}-${row.next}`}
                    className={
                      row.prev === scan.regularized.prev &&
                      row.lead === scan.regularized.lead &&
                      row.next === scan.regularized.next
                        ? "chosen"
                        : ""
                    }
                  >
                    <td>{weight(row.prev)}</td>
                    <td>{weight(row.lead)}</td>
                    <td>{weight(row.next)}</td>
                    <td>{row.loss.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              <strong>Wniosek.</strong> Przy λ = {weight(scan.lam)} wychodzi previous {weight(scan.regularized.prev)}, lead{" "}
              {weight(scan.regularized.lead)}, next {weight(scan.regularized.next)}.
            </p>
            <Hypothesis study={scan.regularized} />
            <p>
              <strong>Czemu previous i next są równe.</strong> Oba wychodzą {weight(scan.regularized.prev)}. Razem to{" "}
              {weight(scan.regularized.prev + scan.regularized.next)}, więc na lead zostaje {weight(scan.regularized.lead)}: około
              dwie trzecie wyniku w samym zdaniu, jedna trzecia w otoczeniu. Siatka nie dała przewagi patrzeniu wstecz nad
              patrzeniem w przód. W newsie zdanie przed i zdanie po doprecyzowują lead z dwóch stron, więc równy podział jest
              tu wynikiem funkcji, a nie skosem w jedną stronę.
            </p>
            <p>
              <strong>Czym jest strata.</strong> To suma kar, nie odsetek trafień. W badaniu 2 liczba{" "}
              {scan.fit.loss.toFixed(3)} to sam kontrast przy samym leadzie: jak daleko najlepsze dopasowanie w temacie jest
              od 1 i jak daleko pary z obcego tematu są od 0. W badaniu 3 liczba {scan.regularized.loss.toFixed(3)} to
              kontrast przy wagach z karą plus człon entropijny przy λ = {weight(scan.lam)}. Sam kontrast w tym punkcie
              wynosi{" "}
              {scan.trace.find((row) => row.lam === scan.lam)?.contrast.toFixed(3)}. Suma jest niższa, bo entropia w środku
              trójkąta jest ujemna i ściąga wynik w dół. {scan.regularized.loss.toFixed(3)} i {scan.fit.loss.toFixed(3)} nie
              są więc dwoma pomiarami tej samej pomyłki. Wewnątrz jednej funkcji mniejsza strata znaczy lepszy punkt tej
              funkcji.
            </p>
            <p>
              <strong>Czemu okolica ma tę samą stratę.</strong> Sąsiedzi o jeden krok, po zaokrągleniu do trzech miejsc, mają
              wszyscy {scan.regularized.loss.toFixed(3)}. Bez zaokrąglenia idą od{" "}
              {Math.min(...scan.around.map((row) => row.loss)).toFixed(5)} do{" "}
              {Math.max(...scan.around.map((row) => row.loss)).toFixed(5)}. Przesunięcie wagi o {weight(scan.step)} prawie
              nie rusza tej funkcji. Minimum jest płaskie: wynik nie wisi na jednym punkcie siatki. Lead może zostać w
              okolicy {weight(scan.regularized.lead)}, a strata zostaje na tym samym poziomie, który pokazuje tabela.
            </p>
            <p>
              Próg θ = {weight(scan.regularized.theta)}. Powyżej niego zostaje {pct(scan.regularized.tpr)}% najlepszych
              dopasowań wewnątrz tematu ({scan.regularized.positives} okien) i {pct(scan.regularized.fpr)}% par z obcego
              tematu ({scan.regularized.negatives} par).
            </p>
          </Study>
          <Study title="Badanie 4. Regresja trzech kosinusów">
            <p>
              <strong>Założenie.</strong> Zamiast minimalizować stratę, pytamy, jak trzy kosinusy naraz przewidują etykietę.
              Y = 1, gdy okna są z jednego tematu, i Y = 0, gdy są z obcych tematów. Nie ma λ.
            </p>
            <p>
              <strong>Metryka.</strong> To zwykła regresja liniowa, najmniejsze kwadraty. β mówi, o ile rośnie przewidywana
              etykieta, gdy kosinus danego członu rośnie o 1, a dwa pozostałe zostają w równaniu. R² to udział wariancji
              etykiety, który ten model tłumaczy. Spadek R² to to, co znika po wyjęciu jednego kanału. Partial R² dzieli ten
              spadek przez wariancję, której reszta modelu nie tłumaczy. Shapley rozdziela także część wspólną, po równo na
              sześć kolejności wchodzenia kanałów. Waga to udział β w sumie trzech β. Ujemne β byłyby obcięte do zera; tu
              wszystkie są dodatnie. Obie klasy mają ten sam łączny ciężar, żeby 3,4 mln par w temacie nie przykryło par
              obcych. R² modelu to {scan.regression.r2.toFixed(3)}, wyraz wolny {scan.regression.intercept.toFixed(3)}.
            </p>
            <Formula
              tex={String.raw`Y \approx \beta_0 + \beta_{\mathrm{prev}}\cos(\mathrm{prev}) + \beta_{\mathrm{lead}}\cos(\mathrm{lead}) + \beta_{\mathrm{next}}\cos(\mathrm{next})`}
            />
            <p>
              Y to etykieta pary okien: 1, gdy oba okna są z jednego tematu, 0, gdy z obcych. β0 to wyraz wolny, czyli
              przewidywanie przy kosinusach równych zero. β_prev, β_lead i β_next to nachylenia trzech członów. cos(prev),
              cos(lead) i cos(next) to kosinusy previous, lead i next między oknem zapytania a oknem kandydata.
            </p>
            <Formula
              tex={String.raw`w_i = \frac{\max(\beta_i, 0)}{\sum_j \max(\beta_j, 0)}`}
            />
            <p>
              i oraz j przebiegają trzy kanały: previous, lead i next. β_i to nachylenie kanału i. max zostawia nachylenie,
              gdy jest dodatnie, a ujemne zamienia na zero. w_i to udział tego nachylenia w sumie trzech, czyli waga kanału.
            </p>
            <Formula tex={String.raw`R^2 = 1 - \frac{\mathrm{SSE}}{\mathrm{SST}}`} />
            <p>
              SSE to suma kwadratów różnic między etykietą Y a wartością z prostej. SST to suma kwadratów różnic między Y a
              średnią etykietą. Przy równym ciężarze obu klas ta średnia wynosi 0,5. R² bliskie 1 znaczy, że prosta tłumaczy
              prawie całą zmienność etykiety.
            </p>
            <Formula
              tex={String.raw`R^2_{\mathrm{partial},i} = \frac{R^2 - R^2_{\setminus i}}{1 - R^2_{\setminus i}}`}
            />
            <p>
              i to jeden kanał. R² to dopasowanie modelu ze wszystkimi trzema kanałami. R² bez i to dopasowanie modelu, z
              którego ten kanał wyjęto. Licznik to spadek R² po wyjęciu. Mianownik to część zmienności, której reszta modelu
              nie tłumaczy.
            </p>
            <Formula
              tex={String.raw`\phi_i = \frac{1}{6}\sum_{\pi}\big(R^2(S_i^{\pi}\cup\{i\}) - R^2(S_i^{\pi})\big)`}
            />
            <p>
              φ_i to udział Shapleya kanału i. π przebiega sześć kolejności, w jakich trzy kanały mogą wchodzić do modelu.
              S_i^π to kanały, które w kolejności π weszły przed i. Różnica w nawiasie to przyrost R² w chwili, gdy i dochodzi.
              Jedna szósta to średnia z tych sześciu przyrostów.
            </p>
            <Formula
              tex={String.raw`\theta = \arg\max_{t} \big(\mathrm{TPR}(t) - \mathrm{FPR}(t)\big)`}
            />
            <p>
              t to próg na gotowym wyniku f, od −1 do 1 co 0,01. TPR(t) to odsetek najlepszych dopasowań w temacie, które są
              równe t albo wyższe. FPR(t) to odsetek par z obcego tematu na tym samym cięciu. θ to t, przy którym ta różnica
              jest największa.
            </p>
            <p>
              <strong>Czemu dalej.</strong> Trzy kosinusy chodzą razem, więc nachylenia wychodzą prawie równe i wagi zostają
              przy jednej trzeciej. R² mierzy dopasowanie liniowej sumy do etykiety tematu i zostawia w β także to, co kanały
              powtarzają po sobie. Badanie 5 odejmuje od sąsiada to, co lead już wie.
            </p>
            <table className="grid summary">
              <thead>
                <tr>
                  <th>kanał</th>
                  <th>β</th>
                  <th>spadek R²</th>
                  <th>partial R²</th>
                  <th>Shapley</th>
                  <th>waga</th>
                </tr>
              </thead>
              <tbody>
                {scan.regression.channels.map((row) => (
                  <tr key={row.name}>
                    <td>{row.name}</td>
                    <td>{row.beta.toFixed(3)}</td>
                    <td>{row.drop.toFixed(3)}</td>
                    <td>{row.partial.toFixed(3)}</td>
                    <td>{row.shapley.toFixed(3)}</td>
                    <td>{weight(row.weight)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              <strong>Wniosek.</strong> β są blisko siebie, więc po podzieleniu przez sumę każda waga wychodzi około jednej
              trzeciej: previous {weight(scan.regression.prev)}, lead {weight(scan.regression.lead)}, next{" "}
              {weight(scan.regression.next)}. Lead {weight(scan.regression.lead)} nie jest większy niż previous plus next (
              {weight(scan.regression.prev + scan.regression.next)}). Próg θ = {weight(scan.regression.theta)}. Powyżej
              niego zostaje {pct(scan.regression.tpr)}% dopasowań w temacie i {pct(scan.regression.fpr)}% par obcych.
            </p>
            <Hypothesis study={scan.regression} />
          </Study>
          <Study title="Badanie 5. Informacja wzajemna na przedziałach">
            <p>
              <strong>Założenie.</strong> Regresja dała trzy podobne nachylenia, bo każdy kosinus liczy też to, co powtarza
              się w pozostałych. Tu pytamy, ile previous i next dokładają, gdy lead jest już znany. Nie ma λ.
            </p>
            <p>
              <strong>Metryka.</strong> To informacja wzajemna Shannona, w bitach, estymowana histogramem. I(X; T) mówi, ile
              bitów rozkład kosinusa i etykieta tematu mają wspólnych. I(prev; T | lead) to reszta previous po leadzie i
              bierze się z reguły łańcuchowej. Kosinus jest pocięty na 40 równych przedziałów od −1 do 1 i sklejony po dwa,
              więc tabela jest na {scan.binned.bin_count} przedziałach. Obie klasy mają masę 1/2. Waga to udział trzech liczb
              w ich sumie: I(lead; T), I(prev; T | lead) i I(next; T | lead).
            </p>
            <Formula
              tex={String.raw`I(X;T) = \sum_{x,t} p(x,t)\log_2\frac{p(x,t)}{p(x)\,p(t)}`}
            />
            <p>
              I(X; T) to informacja wzajemna, w bitach. X to kosinus po pocięciu na przedziały, a przy reszcie warunkowej para
              kosinusów. T to etykieta tematu, 1 albo 0. x to jeden przedział, t to jedna z tych dwóch etykiet. p(x, t) to
              częstość par w przedziale x z etykietą t. p(x) i p(t) to częstości samego przedziału i samej etykiety. Suma idzie
              po przedziałach i obu etykietach. log₂ ustala jednostkę na bit.
            </p>
            <Formula
              tex={String.raw`I(\mathrm{prev};T\mid\mathrm{lead}) = I(\mathrm{lead},\mathrm{prev};T) - I(\mathrm{lead};T)`}
            />
            <p>
              I(prev; T | lead) to bity, które previous jeszcze niesie o etykiecie, gdy lead jest znany. I(lead, prev; T) to
              bity leada i previous razem. I(lead; T) to bity samego leada. Różnica jest resztą previous.
            </p>
            <Formula
              tex={String.raw`I(\mathrm{next};T\mid\mathrm{lead}) = I(\mathrm{lead},\mathrm{next};T) - I(\mathrm{lead};T)`}
            />
            <p>
              To samo dla next. I(next; T | lead) to bity next po leadzie. I(lead, next; T) to bity leada i next razem.
              I(lead; T) znowu schodzi jako to, co lead już wniósł.
            </p>
            <Formula tex={String.raw`w_i = \frac{g_i}{\sum_j g_j}`} />
            <p>
              g_lead to I(lead; T). g_prev to I(prev; T | lead). g_next to I(next; T | lead). i oraz j to te trzy liczby. w_i
              to udział g_i w ich sumie.
            </p>
            <Formula
              tex={String.raw`\theta = \arg\max_{t} \big(\mathrm{TPR}(t) - \mathrm{FPR}(t)\big)`}
            />
            <p>
              t, TPR, FPR i θ są progiem Youdena z badania 4, liczonym już przy wagach z tego badania.
            </p>
            <p>
              <strong>Czemu dalej.</strong> log₂ w tym wzorze liczy bity rozkładu dyskretnego: jak często kosinus wpadł do
              którego przedziału. Sam kosinus jest liczbą ciągłą, od −1 do 1. Pocięcie go na pudełka i wzięcie logarytmu z
              częstości tych pudełek czyta układ masy w kratce, którą sami narysowaliśmy. Inna liczba przedziałów daje inne
              bity. Podstawa logarytmu ustala tylko jednostkę, bit albo nat, i ciągłej skali kosinusa tym nie obejmuje.
            </p>
            <p>
              Drugi powód jest w samej sumie reszt. I(prev; T | lead) i I(next; T | lead) są liczone osobno. To, co previous i
              next wiedzą razem, ponad lead, wchodzi do obu reszt i do wag dwa razy. Lead zostaje przy{" "}
              {weight(scan.binned.lead)} i nie jest większy niż previous plus next.
            </p>
            <p>
              Badanie 6 liczy tę samą informację z odległości między surowymi kosinusami, bez kratki przedziałów. Drugi sąsiad
              wchodzi dopiero wtedy, gdy znany jest lead i drugie skrzydło, a kolejność skrzydeł jest uśredniona, więc wspólna
              reszta wchodzi raz.
            </p>
            <table className="grid summary">
              <thead>
                <tr>
                  <th>kanał</th>
                  <th>I(kanał; T)</th>
                  <th>I(kanał; T | lead)</th>
                  <th>waga</th>
                </tr>
              </thead>
              <tbody>
                {scan.binned.channels.map((row) => (
                  <tr key={row.name}>
                    <td>{row.name}</td>
                    <td>{bits(row.marginal)}</td>
                    <td>{bits(row.conditional)}</td>
                    <td>{weight(row.weight)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              <strong>Wniosek.</strong> Same z osobna trzy kanały niosą prawie tyle samo. Po odjęciu leada previous zostaje
              przy {bits(scan.binned.channels[0].conditional)} bita, next przy {bits(scan.binned.channels[2].conditional)}.
              Wagi: previous {weight(scan.binned.prev)}, lead {weight(scan.binned.lead)}, next {weight(scan.binned.next)}.
              Dodanie obu reszt liczy dwa razy to, co sąsiedzi wiedzą wspólnie, więc lead ma {weight(scan.binned.lead)}, a
              nie większość wyraźną. Próg θ = {weight(scan.binned.theta)}. Powyżej niego zostaje {pct(scan.binned.tpr)}%
              dopasowań w temacie i {pct(scan.binned.fpr)}% par obcych.
            </p>
            <Hypothesis study={scan.binned} />
          </Study>
          <Study title="Badanie 6. Informacja wzajemna bez przedziałów">
            <p>
              <strong>Założenie.</strong> Zostajemy przy tych samych parach i przy tej samej etykiecie. Odpada cięcie
              kosinusa na przedziały. Drugi sąsiad jest warunkowany na leadzie i na drugim skrzydle, a kolejność skrzydeł
              jest uśredniona, więc wspólna reszta nie wchodzi do wag dwa razy.
            </p>
            <p>
              <strong>Metryka.</strong> To ta sama informacja wzajemna warunkowa co w badaniu 5. Dla ciągłych zmiennych pomysł
              k najbliższych sąsiadów jest z Kraskova, Stögbauera i Grassbergera (2004). Przy dyskretnej etykiecie kod liczy
              wzór Rossa (2014): ten sam, którego <code>mutual_info_classif</code> używa dla jednej kolumny. Dla dwóch i trzech
              kolumn naraz ta funkcja zwraca osobną liczbę na kolumnę, więc wspólna informacja idzie tym wzorem na cały
              wektor. Odległość to Czebyszew, k = {scan.signal.neighbors}. Kosinusy są podzielone przez własne odchylenie.
              Wynik w natach jest dzielony przez ln 2, więc jednostką jest bit. Z tematu wylosowano {scan.signal.sample} par i
              tyle samo par obcych, z {scan.signal.pairs_intra} i {scan.signal.pairs_inter}.
            </p>
            <Formula
              tex={String.raw`I(X;T) \approx \psi(N) + \langle\psi(k)\rangle - \langle\psi(n_T)\rangle - \langle\psi(m)\rangle`}
            />
            <p>
              I(X; T) to ta sama informacja co w badaniu 5, liczona z odległości. Wzór daje naty, a liczba w tabeli jest
              podzielona przez ln 2, więc jest w bitach. X to jeden kosinus albo wektor dwóch lub trzech kosinusów, zależnie
              od kolumn w tym liczeniu. T to etykieta tematu. ψ to funkcja digamma. N to liczba par w próbie. k to liczba
              najbliższych innych par o tej samej etykiecie, tu {scan.signal.neighbors}. Nawias kątowy to średnia po parach.
              n_T to ile par w próbie ma etykietę danej pary. m to ile par z obu etykiet wpada w promień Czebyszewa wyznaczony
              przez k-tą najbliższą parę tej samej etykiety.
            </p>
            <Formula
              tex={String.raw`I(\mathrm{prev};T\mid\mathrm{lead},\mathrm{next}) = I(\mathrm{prev},\mathrm{lead},\mathrm{next};T) - I(\mathrm{lead},\mathrm{next};T)`}
            />
            <p>
              Lewa strona to bity previous, gdy lead i next są już znane. Pierwszy człon po prawej to bity trzech kosinusów
              naraz. Drugi to bity leada i next, bez previous.
            </p>
            <Formula
              tex={String.raw`g_{\mathrm{prev}} = \frac{1}{2}\big(I(\mathrm{prev};T\mid\mathrm{lead}) + I(\mathrm{prev};T\mid\mathrm{lead},\mathrm{next})\big)`}
            />
            <p>
              g_prev to przyrost previous. Pierwszy składnik to reszta previous po samym leadzie, czyli gdy previous wchodzi
              drugi. Drugi składnik to reszta previous po leadzie i next, czyli gdy previous wchodzi trzeci. Połowa sumy jest
              średnią z tych dwóch kolejności.
            </p>
            <Formula
              tex={String.raw`g_{\mathrm{next}} = \frac{1}{2}\big(I(\mathrm{next};T\mid\mathrm{lead}) + I(\mathrm{next};T\mid\mathrm{lead},\mathrm{prev})\big)`}
            />
            <p>
              g_next to ten sam przyrost dla next. Pierwszy składnik to wejście drugie, po leadzie. Drugi to wejście trzecie,
              po leadzie i previous.
            </p>
            <Formula tex={String.raw`g_{\mathrm{lead}} = I(\mathrm{lead};T), \qquad w_i = \frac{g_i}{\sum_j g_j}`} />
            <p>
              g_lead to informacja samego leada, bez odejmowania. i oraz j to previous, lead i next. w_i to udział przyrostu
              g_i w sumie trzech przyrostów.
            </p>
            <Formula
              tex={String.raw`\theta = \arg\max_{t} \big(\mathrm{TPR}(t) - \mathrm{FPR}(t)\big)`}
            />
            <p>
              t, TPR, FPR i θ są progiem Youdena z badania 4, liczonym przy wagach z przyrostów g.
            </p>
            <p>
              <strong>Tu zostajemy.</strong> Przyrost leada jest większy niż suma przyrostów sąsiadów. Nie ma λ i nie ma
              cięcia kosinusa na przedziały. Te wagi i próg Youdena policzony przy nich są wynikiem tego badania.
            </p>
            <table className="grid summary">
              <thead>
                <tr>
                  <th>kanał</th>
                  <th>I(kanał; T)</th>
                  <th>I(kanał; T | lead)</th>
                  <th>I(kanał; T | oba)</th>
                  <th>przyrost</th>
                  <th>waga</th>
                </tr>
              </thead>
              <tbody>
                {scan.signal.channels.map((row) => (
                  <tr key={row.name}>
                    <td>{row.name}</td>
                    <td>{bits(row.marginal)}</td>
                    <td>{bits(row.conditional)}</td>
                    <td>{bits(row.both)}</td>
                    <td>{bits(row.gain)}</td>
                    <td>{weight(row.weight)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              <strong>Wniosek.</strong> Same z osobna kanały nadal niosą po około {bits(scan.signal.channels[1].marginal)}{" "}
              bita. Po leadzie previous zostaje przy {bits(scan.signal.channels[0].conditional)}, a gdy doszedł też next,
              przy {bits(scan.signal.channels[0].both)}. Next analogicznie {bits(scan.signal.channels[2].conditional)} i{" "}
              {bits(scan.signal.channels[2].both)}. Średni przyrost skrzydeł to {bits(scan.signal.channels[0].gain)} i{" "}
              {bits(scan.signal.channels[2].gain)}, lead wchodzi z {bits(scan.signal.channels[1].gain)}. Wychodzi previous{" "}
              {weight(scan.signal.prev)}, lead {weight(scan.signal.lead)}, next {weight(scan.signal.next)}. Lead{" "}
              {weight(scan.signal.lead)} jest większy niż previous plus next (
              {weight(scan.signal.prev + scan.signal.next)}). Próg θ = {weight(scan.signal.theta)} jest Youdenem przy tych
              wagach. Powyżej niego zostaje {pct(scan.signal.tpr)}% dopasowań w temacie ({scan.signal.positives} okien) i{" "}
              {pct(scan.signal.fpr)}% par obcych ({scan.signal.negatives} par).
            </p>
            <Hypothesis study={scan.signal} />
          </Study>
        </>
      )}
    </div>
  );
}
