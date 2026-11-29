# clicky-pete

Photography portfolio. React 19 + Vite + Tailwind v4, deployed on AWS Amplify. Photos live in
S3 behind CloudFront; the site reads a single JSON index at runtime.

Amplify deploys two branches: `prod` to https://www.clickypete.photography (the bare domain
redirects there) and `dev` to https://dev.d13yluvb8bpbjw.amplifyapp.com. A merge into `dev` is
checkable there before it ships; production only changes when `dev` is merged into `prod`.

## Commands

```
npm run dev     # dev server, and the only place /admin exists
npm run ci      # validate:manifest + eslint + prettier + build + verify:no-admin
npm run fix     # eslint --fix + prettier --write
```

`npm run ci` must pass before committing. Lint runs with `--max-warnings=10`; there are
currently 7, all pre-existing: five are `react-hooks/set-state-in-effect` in `usePhotos`,
`Gallery`, `Home`, `AdminPage` and `PhotoEditModal`, one is the `Math.random` shuffle in
`Gallery` reported as an impure call during render, and one is a skipped-memoization notice in
`usePhotos`. An eighth warning means something new was added.

## How photos work

`src/data/photos.json` is the source of truth: one entry per photo, holding its id, filename
and tags. The site does not read the repo copy — it fetches the copy published to
`s3://clicky-pete-photography/data/photos.json` via CloudFront. The two are kept in sync by
publishing, never by editing S3 directly.

Each photo exists as three WebP renditions at `photos/{400,800,2000}/<file>`.
`cloudFrontPhotoService.getPhotoUrl()` builds those paths, so the key layout is load-bearing.

The site downloads the manifest once per page load: `cloudFrontPhotoService` shares one
request between every caller and only discards it on failure. A tab left open does not see a
publish until it is reloaded.

**The admin publishes `photos.json` with `Cache-Control: no-cache`, and that header is
load-bearing.** Without it the object carries no caching header, browsers choose a lifetime of
their own from `Last-Modified`, and a returning visitor keeps the previous manifest after a
publish — invalidating CloudFront does not reach a browser's cache. After "Remove and delete
files", that stale copy names objects that no longer exist. Seen once, before the header was
added: Chrome showed 599 entries while live and the repo both held 597, and the live object had
no `Cache-Control` at all. The stale copy had been replaced before it could be inspected, so the
cause is inferred rather than captured. `curl -sI` the live file after a publish and check the
header is there.

Rules that are easy to break:

- **`id` is lowercased, `file` keeps the camera's casing.** Every entry pairs them that way:
  `img-8553` with `IMG_8553.webp`, `psx-20170228-194849` with `PSX_20170228_194849.webp`. The
  id drops the extension, lowercases, and turns underscores into hyphens; the filename only
  swaps its extension. Deriving both from the same slug is a mistake that has already been
  made once, and it leaves the bucket with mixed-case keys.
- **Only 3:2, 4:5 and 4:3 are accepted on upload.** Anything else means the Lightroom export
  used the wrong crop, and the upload is refused with 422 unless `x-allow-any-ratio` is set.
  The list lives in `vite-plugin-admin.ts` and is served to the client via `GET /photos`, so
  it stays in one place.
- **`photos.json` must be written as `JSON.stringify(data, null, 2)` plus a trailing
  newline.** It is in `.prettierignore` (the repo sets `useTabs: true`, which would otherwise
  reformat a generated file), so nothing enforces this but the diff. Any other format churns
  the whole file on every publish.
- **`aspectRatio` is derived from the image, never typed.** It is not an editable field
  anywhere in the admin, and `/__admin/update` refuses to change it.
- **`date` is optional and typed, and an absent one means "unknown".** Stored as `YYYY-MM-DD`,
  which is what makes a string compare chronological — the gallery order depends on that.
  Nothing backfills it: most entries predate the field and stay without one. The admin
  pre-fills EXIF `DateTimeOriginal`, or today when the file carries none, but the server only
  validates what it is sent and never invents a value. Clearing the field drops the key rather
  than storing `""`.
- **Never delete an S3 object that the live `photos.json` still references.** The site breaks
  immediately, regardless of what the repo copy says. Publish first, then delete — which is
  what the admin's "Remove and delete files" does, and why it refuses to delete when the
  publish hits the ETag lock.
- **Uploading refuses to overwrite.** A filename already in `photos.json` returns 409, and so
  does one whose objects exist in the bucket without an entry — removing an entry leaves its
  files behind, so that state is normal and silently overwriting them would lose a photo.
- **Graduations and Engagements carry their own copy**, keyed by collection name in
  `src/config/collectionCopy.ts`: heading, title, description and intro. Renaming either
  collection in the admin stops both `npm run build` and `npm run dev` until the key is renamed
  to match — the check is in `vite.config.ts`, so the copy cannot drop off silently. Places in
  that copy stay broad (a town or a region): a named spot has to match the photos' `location`
  tags, and an earlier attempt named a spot backed by one photo in 85.

### Verify before committing a `photos.json` change

The commit is a record of what is live, so check it against reality first rather than trusting
the file. For every entry added or changed:

```bash
# all three renditions exist for each new file
aws s3 ls s3://clicky-pete-photography/ --recursive --profile clicky-pete | grep "/IMG_0009.webp$"

# the live copy matches the repo copy
curl -s https://photos.clickypete.photography/data/photos.json | node -e "..."
```

Entry counts should agree: repo, live, and objects per size prefix. A mismatch means either
an upload half-finished or the manifest was never published — both worth knowing before the
change is recorded as done.

Removals need the opposite check, and nothing does it for you: an id gone from the repo copy
but still in the live one means the site is still serving that photo, so the commit would
record a removal that has not happened. Compare by id in both directions rather than by count,
since an add and a removal in the same session cancel out.

```bash
# ids in one copy and not the other, both ways
curl -s https://photos.clickypete.photography/data/photos.json > /tmp/live.json
node -e "const l=require('/tmp/live.json'),r=require('./src/data/photos.json');
const L=new Set(l.map(p=>p.id)),R=new Set(r.map(p=>p.id));
console.log('only in repo:',[...R].filter(id=>!L.has(id)));
console.log('only in live:',[...L].filter(id=>!R.has(id)));"
```

Objects left in the bucket for a removed entry are expected — "Remove entry only" keeps them
on purpose, and re-uploading that filename is refused with 409 precisely because they are
still there. Compare entry tags with keys sorted, too: the admin writes `featured` in a
different position than an older hand edit, so a raw string compare reports differences that
are not there.

## The admin (`/admin`)

A dev-only tool for adding and retagging photos: resize to three sizes, upload, update
`photos.json`, invalidate CloudFront. It runs as Vite dev middleware in
`vite-plugin-admin.ts` (`apply: 'serve'`), with the UI in `src/pages/Admin/`.

None of it ships. Two ways that silently stops being true, both of which have happened:

1. **A module-scope `lazy(() => import('./AdminPage'))` still emits a chunk.** Guarding only
   the JSX leaves the import reachable. The `import()` has to sit inside the
   `import.meta.env.DEV` branch itself — see `Router.tsx`.
2. **Tailwind generates classes from source it scans, bundled or not.** The exclusion is
   applied by `adminCssExcludePlugin` (`apply: 'build'`), not written into `globals.css`
   directly — putting it there also strips the classes in dev and leaves the admin unstyled.

`npm run verify:no-admin` greps `dist/` for admin strings and is part of `npm run ci`. If it
fails, something above regressed.

### Local setup

`admin.config.json` (gitignored, see `admin.config.example.json`) holds bucket, region, AWS
profile and CloudFront distribution id. Credentials come from `~/.aws` via the profile name;
nothing AWS-related is `VITE_`-prefixed, since that would inline it into the shipped bundle.

`.admin-state.json` (gitignored) stores the ETag of the last publish. Publishing does a
`HeadObject` first and returns 409 if the live file changed since — an out-of-band edit is
not silently overwritten. If you legitimately need to force a publish, update that file.

The IAM user is scoped to this one bucket plus `cloudfront:CreateInvalidation`.

## Contact form and headers

`customHttp.yml` sets a Content-Security-Policy listing every external host the app may
reach: CloudFront for photos, the API Gateway contact endpoint, and Google Analytics.
**Adding a new external host means adding it there too** — otherwise the request is blocked
in production only, with nothing failing locally to warn you. `style-src` keeps
`'unsafe-inline'` because Framer Motion animates through inline style attributes.

The contact form carries a honeypot: a `website` field positioned off-screen. The handler
answers 200 without sending when it is filled, so a bot learns nothing from the response. The
field name has to match on both sides — `Contact.tsx` and `lambda/contact-form/index.mjs` —
and neither validates that it does.

`lambda/contact-form` is not deployed by Amplify. Changes to it need deploying separately, so
a commit touching the Lambda is not live until that happens.

## Prerendering

`npm run build` ends with `npm run prerender`: a Vite SSR build of `src/entry-server.tsx`, then
`scripts/prerender.mjs` renders every route with React's own `react-dom/static` and writes it
into `dist/` as static HTML. A crawler that never runs JavaScript (every link-preview scraper,
and Google's first pass) gets the title, description, canonical, Open Graph tags, JSON-LD and
page copy. Photos are not in it, since they load in effects and effects never run at build.

The route list comes from `scripts/site-routes.mjs`, which the sitemap reads too, and so does
`vite.config.ts`: it hands the collection names to the app as `__SITE_COLLECTIONS__` (read it
through `SITE_COLLECTIONS` in `config/site.ts`), for markup that has to exist before the manifest
is fetched, such as the `<noscript>` collection links on `/gallery`. Files follow
Amplify's clean URLs: `/about` → `about.html`, `/gallery/Montana` → `gallery/Montana.html`.
`/` is the exception: it goes to `home.html`, and `index.html` stays the empty shell, because
`index.html` is the fallback for every URL without a file and a prerendered Home there would
give those URLs Home's canonical.

Rules that are easy to break:

- **Render has to be a pure function of the path.** `main.tsx` hydrates a prerendered page, so
  anything that reads `window`, the time, or `Math.random` during render rather than in an
  effect causes a hydration mismatch. React recovers by re-rendering on the client, but logs an
  error. A query string the page reads does the same thing (`/gallery/Montana?sort=oldest`),
  which is known and accepted.
- **`progressiveChunkSize` in `entry-server.tsx` stays off.** Without it, React outlines large
  Suspense boundaries: the page arrives hidden after the footer, with an inline script to move
  it into place, and `script-src 'self'` blocks that script. `prerender.mjs` fails the build if
  one appears.
- **`main.tsx` removes the server's head tags before React starts.** The selector there lists
  what `<Seo>` writes. A new kind of tag in `<Seo>` needs adding to it, or every prerendered
  page will carry two of that tag.

**It depends on two rules in the Amplify console** (Rewrites and redirects; not in the repo),
set on 2026-11-01:

1. The SPA rule (the extension allowlist below) is type `404-200`, not `200`. It rewrites only
   requests that have no file, so `about.html` is served for `/about`.
2. Above it: source `/`, target `/home.html`, type `200`.

If either rule is lost, the site falls back to the shell everywhere and still works, but
crawlers see empty pages again.

A URL with no file (`/gallery/Nowhere`, `/about/` with a trailing slash) gets a 301 to a
trailing slash and then a **404**, with the shell as the body, so the app still renders
NotFound. A collection published from the admin has no file until the next build, so a fresh
load of it 404s in the meantime, although the page renders. It is missing from the `/gallery`
`<noscript>` links until then too.

**The rules are app-wide: `dev` and `prod` share them.** Testing a rule change on the dev URL
changes production at the same moment. Ship the files a rule depends on to `prod` first, then
change the rule. After saving, confirm the change on the rules list rather than trusting the
success toast, which can be left over from an earlier save. Then **Redeploy this version**,
because the edge has cached the previous answer for each URL (see below).

## Static files, Amplify rewrites and the edge cache

Amplify rewrites requests that have no file to `/index.html`, so the SPA can route them. The
rule's regex carries an allowlist of extensions it leaves alone:

```
css | gif | ico | jpg | js | png | txt | xml | svg | woff | woff2 | ttf | map | json | webp
```

**Since 2026-11-01 the rule is `404-200`, so a real file is served whatever its extension.**
The allowlist now only decides what a missing file gets: a missing `/assets/*.js` answers 404
rather than an HTML page, which is what keeps a stale chunk request from parsing HTML as
script. Before the change the rule was a plain `200` and shadowed every real file whose
extension was not listed. Production answered with `index.html` and `content-type: text/html`,
a 200, so nothing looked broken. `/sitemap.xml` did exactly this until `xml` was added. If the
rule ever goes back to `200`, that trap comes back with it. Check a new kind of file (a `.pdf`,
a `.webmanifest`, an `.ics`) with `curl -sI` after its first deploy either way.

**Editing the rule appears to do nothing, and that is the second half of the trap.** CloudFront
has already cached the wrong response with `s-maxage=31536000`, a year at the edge, and Amplify
exposes no manual invalidation. A query string does not bust it either — the distribution does
not key on one. **Redeploy this version** on the branch triggers the invalidation without
needing a commit. Until that runs, you are reading the old object and cannot judge whether the
rule is right.

```bash
curl -sI https://www.clickypete.photography/sitemap.xml   # content-type, and x-cache
```

`x-cache: Hit from cloudfront` with a non-zero `age` means the answer is cached, whatever it
says. `Miss` means it came from the origin and can be trusted.

Related: the inline `<script type="application/ld+json">` on the homepage is **not** blocked by
`script-src 'self'`. Browsers enforce `script-src` on executable script, not on data blocks.
This was checked against production rather than assumed.

## Light mode

Dark is the default. The navbar toggle (`ThemeToggle`) puts `.light` on `<html>` and stores
`theme: light` in localStorage; `public/theme-init.js` reapplies it before first paint. It is a
file rather than inline because `script-src` is `'self'`. Styling uses the `light:` custom
variant from `globals.css`, written next to the dark class it overrides:
`bg-gray-900 light:bg-gray-50`.

Rules that are easy to break:

- **A new color class needs its `light:` partner**, or it shows the dark shade on a light page.
  Overlays and text on top of photos (the heroes, collection cards, the photo viewer) are the
  exception: they stay dark and white in both themes on purpose.
- **Nothing reads the theme during render.** `ThemeToggle` swaps its icon and label with
  `light:hidden`, and the header renders both logos. Reading it in render makes the prerendered
  page disagree with the client (see Prerendering).
- **Framer Motion variants write colors as inline styles, which `light:` cannot override.**
  Keep colors in classes and only motion values in variants — see `filterButtonColors` in
  `Gallery.tsx`.

## Conventions

Tabs, single quotes, 120 columns, semicolons — enforced by Prettier on commit via Husky and
lint-staged. Components are organised atoms/molecules/organisms and use Tailwind
utilities, not CSS modules.

Imports use `@/` (mapped to `src/` in `vite.config.ts` and `tsconfig.json`) for anything
outside the current folder, and `./` for a file in the same folder. `../` is a lint error in
`src`. The rule does not see dynamic `import()`, so those follow the convention by hand.

Commits follow Conventional Commits, checked by commitlint, and are grouped by what the
changes have in common — several small commits rather than one covering ten unrelated files.
Stage explicit paths rather than `git add -A`, so an unrelated edit sitting in the working
tree does not end up inside a feature commit.

Committing is its own step, asked for separately — never the automatic end of making a change.
Changes get tested and approved first, so finishing an edit means running `npm run ci` and
saying it is ready, then waiting. Approval to commit covers that commit, not the next one.

Gallery order is by `date`, newest first (`Gallery.tsx` through `utils/photoOrder.ts`), with a
control for oldest and random; `Home.tsx` still shuffles its featured photos on every load.
Array position in `photos.json` carries no meaning either way — the file is kept sorted oldest
to newest so a diff reads chronologically, and nothing depends on that.

## Branching

`dev` and `prod` are never worked on directly. Every change starts as a new branch cut from
`dev`, and lands through a pull request — never a commit or a push straight to either branch.

Neither is ever deleted, and neither is `main` — this repo's `main` was renamed to `dev`, so a
tool or doc still naming `main` is pointing at something that no longer exists here rather than
at a branch that is safe to remove. Exclude all three by name from any branch cleanup instead
of trusting a `--merged` listing.

```bash
git switch dev && git pull
git switch -c <type>/<short-description>
```

Branch off the remote, not whatever `dev` happens to be locally: fetch first, and rebase a
branch that has fallen behind before pushing or opening a PR.

```bash
git fetch origin
git log --oneline HEAD..origin/dev   # empty means up to date
git rebase origin/dev                # only if it is not
```

**Name the branch on the first push.** Cutting one from `origin/dev` — `git switch -c <branch>
origin/dev` — sets its upstream to `dev`, so a later bare `git push` aims your commits at `dev`
rather than at the branch, and the first sign of it is a rejection. Push it by name once, which
also repoints the upstream:

```bash
git push -u origin <branch>
```

If work has already been committed on `dev` by mistake, move it to a branch before pushing:
`git switch -c <branch>` keeps the commits, then reset `dev` back to `origin/dev`.

## After merging a PR

Once the PR shows as merged into `dev`, switch to `dev`, pull, and delete the PR branch locally and
on the remote (GitHub may have already removed it; check with `git ls-remote --heads origin`).
Never delete a branch before its PR merges, and never delete `main`, `dev`, or `prod`.

After each PR merges into `prod`, append an entry to the top of `CHANGELOG.md`: the `prod` PR's
number and its merge date in Mountain Time, then the `dev` PRs it shipped, newest first, and any
commits that went onto `dev` without a PR.
