# Putting the site online for free

**Our site runs on Vercel: https://housefished.vercel.app.** Every push to `main` on GitHub updates it by itself.

**The heavy part stays at home.** The project folder is 18 GB, but nearly all of that is test photos and models that only our own tests use. They aren't in the
repo. What goes online is a folder of plain files: about 50 MB, plus the accurate model of 201 MB. Somebody who only looks around downloads a few MB. There is no server, no database and no key. The AI runs in the
visitor's own browser.

| Host | Free? | Fits? | Good to know |
| --- | --- | --- | --- |
| **Vercel** (our pick) | Yes, Hobby plan, for non-commercial use | Yes | 100 GB of downloads a month. That's about 400 people who measure their own photo, and far more who only look around. Go through GitHub: uploading straight from the computer is limited to 100 MB. |
| **Render**, static site | Yes | Yes | `render.yaml` is ready. Never falls asleep, unlike Render's free web services. Downloads count against a monthly allowance. |
| **Netlify** | Yes | Only for a few visitors | The free 300 credits a month pay for about 15 GB of downloads: about 60 people who measure their own photo. |
| **Cloudflare Pages** | Yes | Not yet | No file may be bigger than 25 MiB. One file of the AI runtime is a little over that. |

Checked on 23 December 2026: [Vercel limits](https://vercel.com/docs/limits), [Vercel Hobby](https://vercel.com/docs/plans/hobby),
[Render](https://render.com/docs/free), [Netlify](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/),
[Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/), [GitHub](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github).

## Vercel, in four steps

1. Put the repo on GitHub. The accurate model is cut into parts of 24 MB, because GitHub refuses files over 100 MB.
2. On [vercel.com/new](https://vercel.com/new), sign in with GitHub and import the repo.
3. Change nothing. Vercel sees that it's Next.js. Press Deploy.
4. Open the link in a private window and on a phone. Then run `npm run test:site -- https://housefished.vercel.app`.

## Any other host

```bash
npm ci && npm run build:files
```

This writes the whole site to `out/`. Upload that folder. The host has to send two extra headers with every page, or the AI is slower on computers without a fast
graphics chip: `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. `render.yaml` and `public/_headers` do that for Render and Netlify.
