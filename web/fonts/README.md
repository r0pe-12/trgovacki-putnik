# Fontovi

Fajlovi su preuzeti 16. 12. 2026. i stoje **neizmijenjeni**: cijeli, kako ih izvor distribuira, bez podskupova i bez prepakivanja. Fraunces fajlovi su samo preimenovani (izvorna imena imaju uglaste zagrade); sadržaj je isti bajt po bajt.

| Font | Fajlovi | Verzija | Izvor | Licenca |
|---|---|---|---|---|
| Fraunces (promjenljivi; ose SOFT, WONK, opsz, wght) | `Fraunces-Variable.woff2`, `Fraunces-Italic-Variable.woff2` | 1.000 | izdanje `1.000` na `github.com/undercasetype/Fraunces`, arhiva `UnderCaseType_Fraunces_1.000.zip`, fascikla `Fonts - Web/` (`Fraunces[SOFT,WONK,opsz,wght].woff2` i `Fraunces-Italic[SOFT,WONK,opsz,wght].woff2`) | SIL OFL 1.1, `LICENSE-Fraunces.txt` (`OFL.txt` iz izvora, komit `7ccdec3`) |
| IBM Plex Sans 400, 500, 600 | `IBMPlexSans-{Regular,Medium,SemiBold}.woff2` | 3.006 (npm paket `@ibm/plex-sans` 2.0.0) | `github.com/IBM/plex`, komit `ba3013d`, `packages/plex-sans/fonts/complete/woff2/` | SIL OFL 1.1, `LICENSE-IBM-Plex.txt` |
| IBM Plex Mono 400, 500, 600 | `IBMPlexMono-{Regular,Medium,SemiBold}.woff2` | 2.005 (npm paket `@ibm/plex-mono` 2.5.0) | `github.com/IBM/plex`, komit `ba3013d`, `packages/plex-mono/fonts/complete/woff2/` | SIL OFL 1.1, `LICENSE-IBM-Plex.txt` |

## Rezervisano ime fonta

- **Fraunces:** licenca ne navodi rezervisano ime („Copyright 2018 The Fraunces Project Authors”).
- **IBM Plex:** licenca navodi rezervisano ime „Plex” („Copyright © 2017 IBM Corp. with Reserved Font Name "Plex"”). Izmijenjena verzija fonta ne bi smjela da nosi to ime. Nas se to ne tiče dok fajlove ne mijenjamo: zato se ne prave podskupovi niti se fajlovi pretvaraju u drugi format.

OFL 1.1 dozvoljava korišćenje i dijeljenje fajlova uz uslov da uz njih ide tekst licence i obavještenje o autorskim pravima; oba fajla licence su u ovoj fascikli.

## Pokrivenost znakova

Provjerava `tests/test_web_static.py` (`test_fonts_cover_our_letters`). Svi fajlovi imaju `č ć š đ ž Č Ć Š Đ Ž`, cifre i `– · × −`.

Znaci koji nedostaju (browser ih uzima iz rezervnog sistemskog fonta):

- IBM Plex Mono: nedostaju `∪`, `Δ`, `ε`. Ima `←`, `≤`, `≥`, `≠`, `∞`, `…`. Pseudokod u `pseudocode/` od znakova van ASCII-ja koristi samo `←` i naša slova, pa se rezervni font u pseudokodu ne javlja.
- IBM Plex Sans: nedostaje `∪`.
- Fraunces: nedostaju `←`, `∪`, `∞`, `Δ`, `ε` (koristi se samo u naslovima).

## SHA-256

```
25e420d8c154303e08322ea77f08997c4aade75653ef18425772ada5abacd0ce  Fraunces-Variable.woff2
b02ea63758999cc1665e5d58ba300e92086f40e414a2de6ed1df949497dc8ba9  Fraunces-Italic-Variable.woff2
78efbe80177406a1b80d5925e706e3366290bf0d5309d7b0bd2d7f0d607f3c4c  IBMPlexSans-Regular.woff2
0497fab52b9c10f9efbec00be509b16d449a1e277098f03af929ef1e7cbddb54  IBMPlexSans-Medium.woff2
0fe2655c3c88b0b4c578b0046333fde7fb60d18419b9d07b4a1e115ac893e7f6  IBMPlexSans-SemiBold.woff2
ba204497f16b6d334cee9d1e963a831b73e3a56e1d6300a8489d18df7214b350  IBMPlexMono-Regular.woff2
33faf307fa6031fb4062276d7320a6d632de890cbb347576fd80cfa01077bc25  IBMPlexMono-Medium.woff2
6a825b4824c01cbb401e829e5a066a1818411bcb3538b5a5792c5ca9b82343c3  IBMPlexMono-SemiBold.woff2
```
