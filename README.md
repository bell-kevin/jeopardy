<a name="readme-top"></a>

# Search Diligently

A free question game on the Book of Mormon and Church history for one player, a family or a class. Every answer comes with its source.

**Play it: https://bell-kevin.github.io/search-diligently/**

![A question on a gold plate with three rings: Which chief judge was murdered by his own brother, as Nephi had told the people from his garden tower?](docs/pictures/tv-question.png)

## Two ways to play

**With teams.** Two to six teams share one phone, laptop or TV. The team whose turn it is chooses one of three topics and answers out loud. The other teams write their answers down, and score half if they have it right. The last round counts double.

Each team says who is on it: kids, adults, or mixed. Kids get easy questions with choices, and adults start in the middle, so they can all play in the same game.

**On your own.** Type an answer or pick from four. Two right answers in a row move you up a level, and a miss moves you down. The questions you miss are saved on your device so that you can go over them later.

| On a phone | The answer, with its verse |
|---|---|
| ![A question with a box to type the answer in](docs/pictures/phone-question.png) | ![The answer, the quoted verse and a link to it](docs/pictures/phone-answer.png) |

## The questions

There are 309: 259 on the Book of Mormon, 40 on Church history and 10 on the Heartland model. They come in nine topics and at five levels. You can choose the topics, and choose the books, so a class can stay with the part it is studying.

- **Every answer has a source.** For the Book of Mormon, that is a verse. For Church history, it is the Doctrine and Covenants or a page on the Church's own site.
- **The quotes are checked by a test.** They come from the 1840 edition, which is in the public domain, and the tests make sure that each one is in the verse it names. Links open today's edition on the Church's site.
- **The first version had mistakes.** [What happened to its 200 questions](docs/question-check.md) lists each one: 117 were right, 66 were fixed and 17 were replaced.
- **The Heartland model is a topic of its own,** and it is off until you turn it on. It is one theory of where the events took place. The Book of Mormon names no modern places, and [the Church doesn't take a position on it](https://www.churchofjesuschrist.org/study/manual/gospel-topics/book-of-mormon-geography?lang=eng).

Did you find a mistake? Open "Look through all 309 questions" in the game, find the question, and tap "Report a mistake."

### Adding or changing a question

The questions are in `site/questions/`, one file for each topic. This is what one looks like:

```js
{ id: 'n35', level: 4, q: 'Which servant woman in King Lamoni’s house had already believed in the Lord for many years?',
  a: 'Abish', wrong: ['Sariah', 'Isabel', 'Esther'], ref: 'Alma 19:16',
  quote: 'she having been converted unto the Lord for many years, on account of a remarkable vision of her father',
  note: 'She ran from house to house to call the people, and it was she who raised the queen (Alma 19:17–29).' },
```

- `level` goes from 1 (starter) to 5 (expert).
- `also` can list other answers that count. Titles, capitals and small spelling slips are taken care of already.
- `quote` has to be word for word from the verse in `ref`. If the verse is new to the game, add its text to `tests/verses-1840.json`.

Then run `npm test`. It tells you if a quote isn't in its verse, if a wrong choice would count as right, or if the question gives its answer away.

## Running it on your computer

You need [Node.js](https://nodejs.org) 22 or newer. There is nothing to install and nothing to build.

```
npm start
```

Then open http://localhost:8080. `npm test` runs the tests.

The site is plain HTML, CSS and JavaScript with no packages. After the first visit it works with no signal. It has no accounts, no ads and no tracking, and everything it remembers stays on your device.

When `main` changes, GitHub tests the game, plays full games in Chrome, and publishes the `site` folder to GitHub Pages.

## Credits

Kevin Bell made this as a personal project. It isn't an official product of The Church of Jesus Christ of Latter-day Saints.

- The 1840 text comes from [BomDB](https://github.com/wordtreefoundation/bomdb).
- The typefaces are [Marcellus](site/fonts/marcellus-license.txt) and [Atkinson Hyperlegible Next](site/fonts/atkinson-hyperlegible-next-license.txt), both under the SIL Open Font License.
- The code is under the [GNU AGPL, version 3](LICENSE).

--------------------------------------------------------------------------------------------------------------------------
== We're Using GitHub Under Protest ==

This project is currently hosted on GitHub.  This is not ideal; GitHub is a
proprietary, trade-secret system that is not Free and Open Source Software
(FOSS).  We are deeply concerned about using a proprietary system like GitHub
to develop our FOSS project. I have a [website](https://bell-kevin.github.io/) where the
project contributors are actively discussing how we can move away from GitHub
in the long term.  We urge you to read about the [Give up GitHub](https://GiveUpGitHub.org) campaign 
from [the Software Freedom Conservancy](https://sfconservancy.org) to understand some of the reasons why GitHub is not 
a good place to host FOSS projects.

If you are a contributor who personally has already quit using GitHub, please
email me at **bellKevin@pm.me** for how to send us contributions without
using GitHub directly.

Any use of this project's code by GitHub Copilot, past or present, is done
without our permission.  We do not consent to GitHub's use of this project's
code in Copilot.

![Logo of the GiveUpGitHub campaign](https://sfconservancy.org/img/GiveUpGitHub.png)

<p align="right">(<a href="#readme-top">back to top</a>)</p>
