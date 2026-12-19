# The class library

Classes of the data layer that come ready with the platform, by what exists in the world — a country, an airport,
a volcano — not by where the data comes from. Each is a class in the platform's language and the feeds that fill it
from the source library (`../sources`). It reaches only the platform's types.

    install({sources: sourceLibrary(), packs: classLibrary()})

Nothing is in a platform until an administrator brings a class in (`class.library`, `class.install`).
Tests: `node --test tests/*.test.mjs` from this folder.
