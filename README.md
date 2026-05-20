# OPO Arrivals FLIC

Android-ready Expo app that reads the public TAP FLIC arrivals page for OPO and presents the data in a cleaner, filterable layout.

## Data Extracted

- Airline
- Arrival flight number
- Origin airport
- Aircraft registration
- Aircraft type
- Stand
- STA, ETA, ATA
- Remarks
- Linked departing flight number
- STD of the departing flight

## Run

```powershell
npm install
npm run android
```

For a quick parser check:

```powershell
npm run test:parser
```

## Notes

The FLIC page is server-rendered HTML. The parser reads stable table-cell IDs such as `TD_CARR_CD`, `TD_FLT_SUF`, `TD_DEP_AIRP_CD`, `TD_AIRC_REG`, `TD_AIRC_TYP`, `TD_ARR_STAND`, `TD_ARR_STA_UTC`, `TD_ARR_ETA_UTC`, `TD_ARR_ATA_UTC`, `TD_DEP_STAT1`, `TD_LINK_FLT`, and `TD_LINK_FLT_STD_LT`.

This is better than scraping the visual text because the displayed page joins values together when copied, while the underlying table remains structured.
