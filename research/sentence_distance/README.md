# Podobieństwo a odległość zdań

## Dane i wybór artykułów

Badanie DiverseSumm obejmuje stałą pulę artykułów mających od 40 do 60 zdań
włącznie: 97 tekstów w 39 grupach tematycznych, 4811 zdań i 118728 unikalnych par.
Wybieramy wszystkie pasujące artykuły z lokalnego `corpus/topics.json`, po
odrzuceniu dokładnych duplikatów po normalizacji białych znaków. Przedział
wybrano według liczebności przedziałów długości, bez porównywania ich efektów.
To analiza eksploracyjna, nie reprezentatywna losowa próba artykułów.

Grupy pochodzą z manifestu. Różne grupy mogą dotyczyć wspólnego wydarzenia,
więc nie muszą być niezależne. Artykuły AP z przesłanych PDF-ów analizujemy osobno.

## Cel i pytanie badawcze

Jak rozkłada się podobieństwo semantyczne między zdaniami wewnątrz artykułów
i jak wiąże się z odległością między zdaniami? Jest to główne pytanie opisowe.
Raportujemy histogram wszystkich par, statystyki poszczególnych tekstów i średnie
według odległości. Hipotezy o kolejności dotyczą wyłącznie pomocniczej kontroli
bezpośredniego sąsiedztwa, a nie całego rozkładu ani kształtu funkcji zaniku.

## Rozkład podobieństw

Histogram ma 40 równych przedziałów od -1 do 1, o szerokości 0,05.
Przedziały są lewostronnie domknięte, ostatni obejmuje również 1.
Dla każdego artykułu liczymy udział wszystkich unikalnych par w przedziale,
a następnie średnią tych udziałów po artykułach. Każdy tekst ma równą wagę;
nie sumujemy wszystkich par w jeden rozkład z dominacją dłuższych tekstów.
Suma średnich udziałów wynosi 1. Dla pojedynczego artykułu histogram przedstawia
zwykłe udziały jego par. Tabela zawiera średnią, medianę i kwartyle wszystkich par
osobno dla każdego artykułu. Maksimum jednej pary nie zastępuje średniej tekstu.
Wyniki dotyczą podobieństwa w reprezentacji MiniLM, nie liczby wspólnych faktów.

## Przygotowanie i pomiar

- Zachowujemy tekst i kolejność zdań; nie przycinamy artykułów do wspólnej długości.
- Normalizujemy białe znaki. Segmentacja chroni skróty, inicjały i liczby,
  zachowując kończące cytaty. Nagłówki już obecne w polu `text` nie są usuwane automatycznie.
- Każde zdanie ma osobny embedding `sentence-transformers/all-MiniLM-L6-v2`, CPU,
  bez kontekstu sąsiadów. Rewizja, wersje bibliotek i liczby skróconych zdań są zapisane.
- Liczymy cosinus dla każdej pary i < j wewnątrz tego samego artykułu.
  Odległość d = j-i, liczba par dla d wynosi n-d. Pomijamy przekątną.
- Dla każdej odległości zapisujemy średnią, medianę, odchylenie standardowe
  (ddof=0), kwartyle i zakres. Pary współdzielą zdania; nie są niezależnymi obserwacjami.

## Wykres dla stałej puli

Pokazujemy odległości 1-39, czyli do minimum długości wybranych tekstów minus 1.
W każdym punkcie występują te same 97 artykułów. Najpierw liczymy średnią dla d
w każdym tekście, potem średnią po artykułach, z równą wagą każdego tekstu.
Liczba par maleje, ale skład i liczba artykułów się nie zmieniają.
Pasmo to 25.-75. percentyl średnich artykułów, nie przedział ufności.

To eliminuje zmianę składu puli w obrębie wyświetlanego zakresu, ale nie usuwa
różnic stylu i tematu. Podsumowanie liczby wszystkich par dotyczy całych tekstów.
Średnia sąsiadów i tasowanie także korzystają z całych artykułów.

## Analiza pomocnicza: kontrola przez tasowanie

H0, model odniesienia: przy ustalonej treści każdy porządek zdań danego artykułu
traktujemy jako jednakowo prawdopodobny; kolejności losujemy niezależnie między tekstami.
H1: średnie podobieństwo sąsiadów po artykułach jest wyższe w oryginale niż przy
losowym uporządkowaniu. Nie jest to hipoteza o całym rozkładzie podobieństw.


T to średnia podobieństw n-1 par sąsiadów. Nie łączymy końca z początkiem tekstu.
Oczekiwana wartość T przy losowej kolejności równa jest średniej wszystkich par.
Dla każdego tekstu wykonujemy 1000 permutacji. Treść i podobieństwa par pozostają
stałe; zmienia się wybór par sąsiadujących. Nie liczymy ponownie embeddingów.

NumPy default_rng/PCG64, ziarno główne 20261217, osobne stabilne strumienie dla źródeł.
Statystyka zbiorcza jest średnią T po artykułach. Każda próba kontrolna tasuje
wszystkie wybrane artykuły osobno i ponownie liczy tę średnią.
Jednostronne p Monte Carlo = (k+1)/(B+1), B=1000, remisy w prawym ogonie
z tolerancją 1e-12. Minimalne p to 1/1001. P nie jest prawdopodobieństwem H0.

Wykonujemy też 2000 losowań całych grup manifestu ze zwracaniem, ze strumieniem
SeedSequence([seed, 1]). Efekt to T minus oczekiwana średnia losowa. W każdej próbie
dzielimy sumę efektów przez liczbę wybranych artykułów; raportujemy percentylowy
przedział 95%. Zależności między różnymi grupami mogą nadal zaniżać niepewność.

## Wynik i ograniczenia

Średnia sąsiadów: 0,345511. Oczekiwana średnia przy tasowaniu: 0,262796.
Różnica: 0,082715 jednostki cosinusa. Wynik wskazuje na większe podobieństwo
sąsiadów względem losowej kolejności w tej puli. Nie dowodzi liniowego ani
monotonicznego zaniku. Nie wyznacza progów D/F/Add/R. Wpływ mogą mieć nazwy,
powtórzenia i sekcje. Zdanie może zawierać kilka faktów; wysoki cosinus nie
oznacza identycznej informacji ani braku sprzeczności.

Dalszy etap to audyt segmentacji i porównanie funkcji stałej, liniowej oraz
wykładniczej na odłożonych grupach wydarzeń, z kontrolą duplikatów przybliżonych.

## Uruchomienie i pliki

```powershell
python backend/sentence_distance_cohort.py --min-sentences 40 --max-sentences 60
```

Skrypt korzysta z przygotowanych podobieństw i nie modyfikuje źródłowych tekstów.
Inny zakres można podać argumentami. Pusty lub niepoprawny przedział kończy się błędem.
Jeśli źródłowe artykuły się zmieniły, najpierw przygotuj ich embeddingi i macierze:

```powershell
python backend/sentence_distance_corpus.py --permutations 1000 --seed 20261217 --bootstraps 2000
```

- Wynik badania: `frontend/src/researchData/diverseLengthDistance.json`.
- Szczegóły artykułów: `frontend/public/research/sentence-distance/<id>.json`.
  Podobieństwa zapisano jako spłaszczony górny trójkąt macierzy z pełną precyzją.
- Histogram par: `frontend/public/research/sentence-distance-cohort/pair-distribution.svg`.
- Wykresy do odtworzenia: `frontend/public/research/sentence-distance-cohort/`.
- Pamięć podręczna embeddingów: `data/sentence-distance/` (ignorowana przez Git).
- Testy: `python -m unittest discover -s backend -p "test_sentence_distance*.py" -v`.

Interfejs pokazuje zapisany wynik; nie uruchamia modelu w przeglądarce.

## Osobny pilotaż AP

Oczyszczony tekst z przesłanego PDF-u: `louvre_article.json`. Autorzy: Nicolas
Vaux-Montagny i Sam Metz, Associated Press, aktualizacja 2025-10-30. Usunięto
metadane, podpis wideo, nagłówki sekcji, stopki i notę autora; zachowano tekst
główny i cytaty. PDF potrzebny jest tylko do powtórzenia ekstrakcji.

Wynik: 43 zdania, 903 pary, T=0,327357, oczekiwana średnia losowa 0,231377,
różnica 0,095980, jednostronne p=1/1001. Jest dostępny osobno w wyborze zakresu badania.

```powershell
python backend/sentence_distance.py
python backend/sentence_distance.py --reuse-scores --permutations 1000 --seed 20261217
python backend/sentence_distance.py --pdf "C:\sciezka\artykul.pdf"
```

Reguły ekstrakcji PDF są przeznaczone dla konkretnego przesłanego dokumentu AP.
Wyniki pilotażu i jego wykresy pozostają w `frontend/src/researchData/louvre*`.


## Osobny przykład AP: powrót astronautów NASA

Przesłany pięciostronicowy PDF "Behind the story of the return of stuck NASA
astronauts Butch Wilmore and Suni Williams", Haya Panjwani, AP, 2025-03-18.
To wstęp i transkrypcja rozmowy z Marcią Dunn, a nie klasyczny artykuł narracyjny.
Zachowano dwa akapity wstępu i rozmowę, w tym jej przedstawienie uczestniczek.
Usunięto oznaczenia mówców, osobną zapowiedź audio, zakończenie produkcyjne,
podpisy zdjęć, stopki i biografię autorki. Nie usuwano krótkich wypowiedzi
("Right?", "Done.") ani pytań. Segmentacja interpunkcyjna traktuje również
urywane wypowiedzi jako jednostki. Należy to uwzględnić przy porównaniu z prozą.

Metoda pomiaru jest identyczna jak w pilotażu Luwru: samodzielne embeddingi
MiniLM, wszystkie unikalne pary wewnątrz tekstu, odległość j-i, 1000 tasowań,
ziarno 20261217, jednostronne p Monte Carlo. Wynik nie wchodzi do DiverseSumm.

- 107 zdań/jednostek, 5671 unikalnych par, 106 par sąsiadów na kolejność.
- Średnia dla sąsiadów: 0,253982.
- Oczekiwana średnia przy tasowaniu: 0,163203.
- Średnia z 1000 wylosowanych kolejności: 0,162858.
- Różnica względem oczekiwanej średniej losowej: 0,090778.
- Średnia dla odległości co najmniej 54 zdań: 0,141250.
- 0/1000 tasowań osiągnęło wynik oryginału; p=1/1001, około 0,000999.
- Brak zdań przekraczających limit 256 tokenów.

W tym tekście oryginalni sąsiedzi są średnio bardziej podobni niż przy losowym
uporządkowaniu. Nie jest to dowód liniowego zaniku ani ogólny wniosek o rozmowach.

```powershell
python backend/sentence_distance.py --study astronauts
python backend/sentence_distance.py --study astronauts --reuse-scores --permutations 1000 --seed 20261217
python backend/sentence_distance.py --study astronauts --pdf "C:\sciezka\astronauci.pdf"
```

Oczyszczony tekst i SHA-256 źródłowego PDF-u: `astronauts_article.json`.
Wyniki i wykresy: `frontend/src/researchData/astronautsDistance.json`,
`astronautsDistance.svg`, `astronautsPermutation.svg`.
W interfejsie: Badania > Podobieństwo a odległość zdań > AP: powrót astronautów NASA.


