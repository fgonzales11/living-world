# Typical traffic

The vehicles in the map and in the street view are simulated. How many there are, how fast they go and what they are comes from a model of what is usual at a place, an hour, a day, a month and in some weather. It is not a measurement of this minute.

`web/street/src/flow.js` is the arithmetic. `web/street/src/flow-data.js` holds the tables. `tests/flow.test.ts` checks both.

## How it works

1. A lane of a kind of road (highway, arterial, street) carries a number of vehicles on an average day.
2. That number is multiplied by a factor for the month and one for the day of the week. On a holiday a factor for the holiday takes the place of the weekday's.
3. The hour takes its share of the day. There are three shapes of day: a working day, a Saturday and a Sunday.
4. Cities known for their jams fill their lanes further. The nearer a lane is to its capacity, the slower it goes.
5. Weather lowers both the number of vehicles and their speed.
6. The mix of trucks, buses, taxis and two-wheelers comes from the city, or else from its region.

In the southern half of the world the months are moved by half a year, unless a city or region has its own southern ones.

## Where it is used

- **From the air.** `web/src/live/traffic.ts` asks the model for the hour and weather shown and hands the answer to the ground's shader (`web/src/engine/traffic.ts`), which paints the vehicles. Close to the ground, `web/src/engine/vehicles.ts` puts bodies where the paint has them. More drive towards the centre in the morning and away from it in the evening. Vehicles on this map do not stop at lights, and pass through one another where roads cross.
- **On foot.** `web/street/src/town-flow.js` lays the same figures on the lanes of the blocks around you, and `web/street/src/traffic.js` drives them: they stop at lights and for people and for each other.
- One-way streets come from Overture. The tiles the site keeps carry them since `tools/live_tiles.ts` keeps `access_restrictions`.

## Where the figures come from

Read on 29 December 2026. Many official files could not be opened from where this was made (the spreadsheets of the UK's DfT, for one), so some official figures were taken from pages that quote them. "Off a graph" means that the values were read from a drawn line and are approximate.

| Table | Source | What was taken |
| --- | --- | --- |
| Hours, America | [EPA, Population and Activity of Onroad Vehicles in MOVES5](https://19january2025snapshot.epa.gov/system/files/documents/2024-11/420r24019.pdf), table 13-4 | All 24 hours of an urban weekday and weekend. The counts behind them are of 1995, and EPA still uses them |
| Weekdays, America | The same, table 13-3 | 76.2% of urban traffic falls on Monday to Friday |
| Months, America | [FHWA miles driven, at FRED](https://fred.stlouisfed.org/data/VMT) | Monthly totals of 2023 to 2025, which we divided by the days in each month |
| Hours, days, months, Europe | DfT tables [TRA0305 to TRA0307](https://www.gov.uk/government/statistical-data-sets/tra03-motor-vehicle-flow), as quoted by [GoShorty](https://goshorty.co.uk/blog/is-traffic-getting-worse/) | All days (2025) and months (2021 to 2025), and seven hours of a working day |
| Weekends, Europe | [DfT, Annual Road Traffic Estimates 2012](https://assets.publishing.service.gov.uk/media/5a7cda4040f0b65b3de0b8d8/road-traffic-statistics-2012.pdf) | In words only: a peak from 11 to 13, no evening peak on Saturdays |
| Hours, days, months, Asia | Hong Kong's traffic census, stations [1007](https://www.td.gov.hk/filemanager/en/content_4568/a1/S1007.pdf), [1015](https://www.td.gov.hk/filemanager/en/content_1373/A2/S1015.pdf), [4215](https://www.td.gov.hk/filemanager/en/content_4379/A3/S4215.pdf) | Averages of the three, off graphs, 2005 to 2011 |
| Hours, Latin America | [SIATA, Medellín, camera on Calle 30](https://siata.gov.co/laura/Trafico_Vehicular/WeekDay.pdf) | Hourly counts by weekday, off a graph |
| Weekdays, Latin America | [CET São Paulo, technical note 242](https://www.cetsp.com.br/media/478886/nt242.pdf) | Each day against Friday, in the city centre |
| Hours and days, Middle East | [Qatar's Transportation Master Plan, book one](https://mot.gov.qa/sites/default/files/2025-02/01%20Executive%20Summary_English_3.pdf) | A weekday, a Friday and the week, off graphs |
| Peak hours, southern Europe | [Barcelona, Dades bàsiques de mobilitat 2012](http://prod-mobilitat.s3.amazonaws.com/DB_2012_compr.pdf) | Peaks at 8-9 inwards and 19-20 outwards, and the mix on main roads |
| Congestion of cities | [TomTom Traffic Index 2025](https://www.tomtom.com/traffic-index/), its country and city pages | The average congestion level of the city centre, rounded |
| Congestion of countries | [TomTom's e-book](https://download.tomtom.com/open/banners/Traffic-Index-E-book.pdf) | The countries it names |
| Taxis, New York | [TLC and DOT, congestion study](https://www.nyc.gov/assets/tlc/downloads/pdf/fhv_congestion_study_report.pdf) | About half of the traffic counted in Manhattan |
| Ride-hail, six US cities | [Fehr & Peers for Uber and Lyft](https://cdn.mynorthwest.com/mynw/wp-content/uploads/2019/08/TNC-VMT-Findings.pdf) | Its share of the distance driven in the core county, September 2018 |
| Mix, London | [Mayor's answer 2022/0840](https://www.london.gov.uk/sites/default/files/mqt/0840%20Table_Proportion%20of%20London%3Fs%20Traffic%20Made%20Up%20Of%20Ride-Sharing%20Vehicles%20.pdf) | Shares inside and outside the congestion zone |
| Mix, Paris | [Road safety plan 2018-2022](https://www.onisr.securite-routiere.gouv.fr/sites/default/files/2019-03/03_01_01%20DGO_75_Paris_2018-2022%20ns.pdf) | Shares of 2016 |
| Mix, São Paulo | [CET, volumes and speeds 2019](https://ssl.cetsp.com.br/media/1113490/relatorio-msvp-2019-revisao-2-junho-22.pdf) | Shares in the rush hours |
| Mix, Mexico City | [ISSRC, 2004](http://www.issrc.org/ive/downloads/reports/MexicoCityMexico.pdf) | Shares of the distance driven. Motorcycles have grown since |
| Mix, Bogotá | [Thesis, Universidad de los Andes](https://repositorio.uniandes.edu.co/server/api/core/bitstreams/a945af81-c599-42dc-bb05-9858bcbc7816/content) | Motorcycles, on one street |
| Mix, Delhi and Mumbai | [CRRI, Traffic Characteristics of India](https://easts.info/on-line/proceedings_05/1009.pdf) | Shares of 2002 |
| Mix, Bangkok, Hanoi, Ho Chi Minh City | [Asian Institute of Technology](https://www.epa.gov/sites/default/files/2015-09/documents/oanh.pdf) | Distance driven by kind of vehicle, which we turned into shares |
| Mix, Jakarta | [ADB and AIIB](https://asiantransportobservatory.org/documents/335/Jakarta_state_of_play.pdf), [ESCAP](https://www.unescap.org/sites/default/files/Greater%20Jakarta%20-SUTI%20Report.pdf) | Motorcycles from 25 to 55% of counts |
| Santa Cruz | [Caltrans, traffic volumes 2010](https://dot.ca.gov/-/media/dot-media/programs/traffic-operations/documents/census/aadt/2010-aadt-volumes-a11y.pdf) | The busiest month against the average, on Highway 1 |
| US holidays | [FHWA, 418 counting stations](https://rosap.ntl.bts.gov/view/dot/58038) | Change against the same weekday, at Independence Day, Thanksgiving, Christmas and New Year's Eve |
| Moon and sun feasts | [Eid, Diwali, Holi and Lunar New Year](https://iliafiliaev.com/giftwise/eid-diwali-lunar-new-year-dates/) | Dates of 2026 to 2030 |
| Capacity of a lane, free speed of highways | [FHWA, sample methodologies](https://www.fhwa.dot.gov/ENVIRonment/air_quality/conformity/research/sample_methodologies/emismeth07.cfm), after NCHRP Report 387 | Its worked example for urban roads |
| Traffic of whole roads | [FHWA, Highway Functional Classification](https://www.govinfo.gov/content/pkg/GOVPUB-TD2-PURL-gpo76739/pdf/GOVPUB-TD2-PURL-gpo76739.pdf) | Ranges, which our lane figures stay within |
| Weather | [FHWA Road Weather Management Program](https://ops.fhwa.dot.gov/weather/roadimpact.htm) | Ranges for speed and volume. Our figures are picked within them |

The dates of Chuseok, Seollal, the Mid-Autumn Festival, Eid and Yom Kippur were worked out with the calendars built into JavaScript. Orthodox Easter was worked out with the usual formula. The other holidays are written from general knowledge of each country's calendar and were not checked against its laws.

## What we estimated

- Most hours of Europe's working day (DfT's seven are fixed), and both of Europe's weekend days.
- All of southern Europe's hours apart from its two peaks, and its quiet August. Paris has a quiet August too.
- How America's one weekend profile splits into a Saturday and a Sunday, and how its week splits into days.
- The Saturday of the Middle East, and the whole week of the Emirates, Israel, India and Africa.
- The months of every region but America, Europe and East Asia.
- The vehicle mix of regions, and of every city not named in the table above. London and New York are set between their centre and their outskirts.
- Congestion in Oakland, Santa Cruz, Moscow, Tel Aviv, Lagos, Karachi, Dhaka, Seoul, Shanghai, Beijing and Guangzhou. TomTom leaves China out, and we found no page for the others.
- How busy holidays are outside the US, and the smaller holidays in it.
- How many vehicles a lane carries in a day, within FHWA's ranges for roads.
- Free speeds on arterials and streets, and the figures for sleet and for a wet road after rain.
- How far each city reaches.

## Limits

- One region stands for many countries. Tokyo has Hong Kong's hours, and Buenos Aires has Medellín's.
- Winter seasons of beach and desert cities (Miami, Phoenix) and ski towns are not in it, because we found no figures we could use.
- A city has the weekdays of its region. Only Santa Cruz has fuller weekends in summer, as the [county's transport plan](https://sccrtc.org/wp-content/uploads/2022/02/Chapter%203%20Travel%20Patterns.pdf) says of Highway 17; by how much is our estimate.
- On foot, there are 1.6 times as many vehicles as the figures give, because one sees only a few blocks. Where more are usual than the device can draw (36 on a computer, 5 on a phone), a busy hour is shown with that many.
- Ramadan changes the hours of a whole month. That is not in it.
- Feasts that follow the moon are listed to 2030. Eid may fall a day later where the moon is sighted.
