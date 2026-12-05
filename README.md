# RecallHSC

Memorise HSC essays by recalling them from memory, a few words at a time, until you can write the whole thing.

- **RecallHSC:** <https://timliniscool.github.io/recallhsc/>
- **Beta** (new features first): <https://timliniscool.github.io/recallhsc/beta/>
- **Music** (music essays with notated quotes): <https://timliniscool.github.io/recallhsc/music/>

## What it does

- Builds each sentence chunk by chunk, then recalls sentences, quotes with analysis, paragraphs and the whole essay.
- Marks every attempt and shows exactly which words you missed.
- Lets you write answers by hand with Apple Pencil or a stylus; your writing is read on the device.
- Works offline, installs like an app, and needs no account. Sign in only if you want sync across devices.

## Run it locally

```
npm install
npm run serve      # http://localhost:5179/recallhsc/
npm test           # unit, browser and accessibility tests
```

The site is plain HTML, CSS and JavaScript in `app/`; there is no build step. Run `npm run stamp` after changing files so the offline copy updates.
