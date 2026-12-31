# Data sources

Checked on 31 December 2026.

|          |                                                                                                |
| -------- | ---------------------------------------------------------------------------------------------- |
| Source   | [mfnav.in](https://mfnav.in), an independent site that republishes AMFI's NAVs from April 2006 |
| Terms    | <https://mfnav.in/terms>                                                                       |
| Allowed  | Any use of NAV and scheme data, including showing it to our own users                          |
| Required | A visible, linked credit: "NAV data via mfnav.in"                                              |
| Not used | Its calculated metrics (returns, risk, category averages), which are reserved                  |
| Limits   | 120 requests a minute. The loader waits 0.6 seconds between requests and keeps its own copy    |

## AMFI

NAVs are first published by the Association of Mutual Funds in India. AMFI's own
[terms](https://www.amfiindia.com/terms-of-use) limit its site to personal, non-commercial use, so this
project does not load from AMFI directly. mfnav.in says it claims no ownership of the underlying data.

## Old fund names

`loader/aliases.csv` lists former names. Each line has a link to where the rename was reported.
