# Offline dependencies

The game loads Three.js and the fonts from this directory, so playing the downloaded game requires no package installation or external CDN.

| Dependency | Package version | License |
| --- | --- | --- |
| [Three.js](three.min.js) | three 0.160.1 | [MIT](three.txt) |
| Barlow, Latin 400 and 600 | @fontsource/barlow 5.2.5 | [SIL Open Font License](barlow.txt) |
| Cinzel, Latin 400 and 600 | @fontsource/cinzel 5.2.5 | [SIL Open Font License](cinzel.txt) |

When updating a dependency, keep its license alongside it. Update [the package manifest](../../package.json) and lockfile to match the files shipped here. Test [the game](../index.html) offline after making changes.
