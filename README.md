# Greenbay Ads Dashboard

This project now includes both:

- a frontend dashboard for all-history, month-by-month, and day-by-day Facebook Ads analysis
- a small Node backend that securely proxies Meta Ads Insights data through `/api/meta-insights`
- an account-list endpoint so you can load and select from multiple accessible ad accounts
- campaign-level reporting so you can compare and filter results by campaign
- an ecommerce-oriented KPI layer with CPC, cost / result, ROAS, ROI, and AOV

## Files

- `index.html`: dashboard page
- `styles.css`: visual styling
- `app.js`: dashboard logic, charts, KPI aggregation, and data normalization
- `server.js`: static file server and secure Meta proxy
- `.env.example`: backend configuration template

## What The Access Token Is

The access token is Meta's credential that authorizes your app to read your ad account data.

Important:

- do not put this token in `app.js` or any browser code
- keep it in `.env` on the backend
- for a read-only reporting dashboard, `ads_read` is the key permission you want
- one Meta app can work across multiple ad accounts, as long as the token you generate has access to them

## Local Run

This backend uses only built-in Node APIs, so you do not need to install packages. You do need a recent Node version with native `fetch` support.

1. Install Node.js 18+ if it is not already installed.
2. Copy `.env.example` to `.env`.
3. Fill in your real Meta token in `.env`.
4. Run `node server.js`.
5. Open [http://localhost:3000](http://localhost:3000).

On startup, the page will try to:

1. load the ad accounts your token can access
2. select the first account automatically
3. load campaign-level insights for that account

If you pick a different ad account in the selector, the dashboard will load that account automatically. You can still use the manual `Load accounts` and `Load` buttons any time you want to refresh.

## `.env` Example

```env
PORT=3000
META_ACCESS_TOKEN=replace_with_your_long_lived_meta_token
META_AD_ACCOUNT_ID=882610007139286
META_BUSINESS_ID=
META_API_VERSION=v23.0
META_LEVEL=campaign
META_FIELDS=campaign_id,campaign_name,date_start,date_stop,impressions,clicks,spend,actions,action_values
DASHBOARD_PASSWORD=replace_with_a_private_password
DASHBOARD_SESSION_SECRET=replace_with_a_long_random_secret
DASHBOARD_SESSION_HOURS=12
```

If Meta requires a newer API version in your app, update `META_API_VERSION` to match the version shown in your Meta developer dashboard.

If both ad accounts sit under the same Business Manager or Business Portfolio, you can also fill in `META_BUSINESS_ID` so the backend can try the business-level account listing route.

The default backend setup is now campaign-level so the dashboard can aggregate totals and also split metrics by campaign.

The frontend defaults to purchase-style result mapping through `window.APP_CONFIG.resultActionTypes`, so the dashboard behaves like an ecommerce reporting view out of the box. If you want lead generation instead, swap those action types to the lead actions you use in Meta.

## Optional Password Protection

If you want the deployed dashboard to show a password page before anyone can access it, set:

- `DASHBOARD_PASSWORD`: the password visitors must enter
- `DASHBOARD_SESSION_SECRET`: a long random string used to sign the login cookie
- `DASHBOARD_SESSION_HOURS`: how long a login stays valid, default `12`

When `DASHBOARD_PASSWORD` is set, the app:

- redirects visitors to `/login`
- protects the dashboard page and the Meta API proxy routes
- keeps `/api/health` open so Render health checks still work

For Render, add those values as environment variables in the service settings. Do not commit them to GitHub.

## Meta App Setup

Use this sequence:

1. Go to [Meta for Developers](https://developers.facebook.com/).
2. Sign in with the Facebook account that has access to ad account `882610007139286`.
3. Create a new app.
4. Choose the app type or use case that supports the Marketing API for business tools.
5. Add the Marketing API product or equivalent business use case in the app dashboard.
6. In the app's permissions flow, request `ads_read`.
7. If you plan to manage campaigns later, also request `ads_management`.
8. Use Meta's tools to generate a user access token for your app with the required permissions.
9. Exchange that short-lived token for a longer-lived token if Meta offers that flow for your setup.
10. Put the resulting token into `.env` as `META_ACCESS_TOKEN`.

For your current dashboard, `ads_read` is enough because this app only reads reporting data.

## Multiple Ad Accounts

You do not need a separate Meta app for each ad account.

Use one app, then:

- generate a token for a user or business identity that can access both accounts
- let the backend call the account-list endpoint
- let the dashboard select the first available account automatically, or pick a different one in the selector

If the token only sees one account, that is usually an access or Business Manager assignment issue, not an "app per account" requirement.

The backend now supports two ways to list accounts:

- `/me/adaccounts` for the accounts the authenticated token can access
- `/{business-id}/owned_ad_accounts` and `/{business-id}/client_ad_accounts` when you provide `META_BUSINESS_ID`

If the business-level route needs additional business permissions in your Meta setup, the simpler `/me/adaccounts` path is still useful for a selector.

## Strong Cross-Reference Pairs

These are the most useful combinations to compare in the dashboard:

- `Spend vs Revenue`: best for ROAS and ROI
- `Clicks vs Results`: best for conversion rate and landing page quality
- `Spend vs Results`: best for cost / result and acquisition efficiency
- `Revenue vs Results`: best for average order value
- `CPC vs ROAS`: best for spotting when traffic cost rises faster than value returned

The dashboard now includes a dedicated cross-reference section for these pairings.

## Meta Data Route

The backend endpoint is:

```text
GET /api/meta-insights
```

It accepts:

- `account_id`
- `start_date`
- `end_date`
- `time_increment`
- `fields`
- `level`

Example:

```text
http://localhost:3000/api/meta-insights?account_id=882610007139286&start_date=2026-01-01&end_date=2026-03-31&time_increment=1
```

The frontend automatically sends:

- your account ID
- the selected start date
- the selected end date
- `time_increment=1` for day-level rows
- `level=campaign` so each day can also be grouped and filtered by campaign

## Ad Account List Route

The backend also exposes:

```text
GET /api/meta-ad-accounts
```

By default it tries to return the ad accounts visible to the current token. If `META_BUSINESS_ID` is set, it can also query business-owned and client-shared ad accounts from that business context.

## Supported Frontend Payloads

The dashboard accepts any of these:

### Normalized daily records

```json
[
  {
    "date": "2026-03-01",
    "campaign_id": "120000000000001",
    "campaign_name": "Retargeting - Warm",
    "impressions": 15320,
    "clicks": 268,
    "conversions": 21,
    "spend": 419.5,
    "revenue": 1210
  }
]
```

### Meta Ads Insights style rows

```json
{
  "data": [
    {
      "date_start": "2026-03-01",
      "impressions": "15320",
      "clicks": "268",
      "spend": "419.5",
      "actions": [
        { "action_type": "purchase", "value": "21" }
      ],
      "action_values": [
        { "action_type": "purchase", "value": "1210" }
      ]
    }
  ]
}
```

`app.js` already normalizes common Meta rows into the dashboard's daily format. For imported daily JSON, both `conversions` and `results` are accepted as the result-count field. For Meta Insights payloads, the default result mapping is purchase-based so the KPI set reads like an ecommerce dashboard.

## Current Limitations

- The backend assumes your reporting is available through Ads Insights at the account level.
- Result and revenue normalization default to common purchase action types, but you can change them in `window.APP_CONFIG.resultActionTypes` for lead-gen setups.
- I could not run a live Meta request in this workspace because network access and a local Node runtime were not available here.

## Next Best Move

Once you create the Meta app and have a token, the fastest path is:

1. put the token in `.env`
2. optionally add `META_BUSINESS_ID` if you want business-level account listing
3. run `node server.js`
4. open [http://localhost:3000](http://localhost:3000)
5. let the page auto-load the first accessible ad account
6. change the account in the selector if you want a different one

If Meta returns a permission or field error, send me that exact response and I can adapt the endpoint quickly.
