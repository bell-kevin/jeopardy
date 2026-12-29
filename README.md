<a name="readme-top"></a>

# Search Diligently

A free question game on the Book of Mormon and Church history for one player, a family or a class. Every answer comes with its source.

**Play it: https://bell-kevin.github.io/search-diligently/**

![A question on a gold plate with three rings: Which chief judge was murdered by his own brother, as Nephi had told the people from his garden tower?](docs/pictures/tv-question.png)

## Three ways to play

**With teams.** Two to six teams share one phone, laptop or TV. The team whose turn it is chooses one of three topics and answers out loud. The other teams write their answers down, and score half if they have it right. The last round counts double.

Each team says who is on it: kids, adults, or mixed. Kids get easy questions with choices, and adults start in the middle, so they can all play in the same game.

**On separate phones.** Everyone answers on their own phone at the same time, with questions at their own level. One person starts a game and shares its link, its code or its QR code, and the others join with nothing but a nickname. The phone that runs the game can play too, or a laptop or TV can be the screen that everyone watches. There is nothing to sign up for and nothing to pay. [How it works](#playing-on-separate-phones)

**On your own.** Type an answer or pick from four. Two right answers in a row move you up a level, and a miss moves you down. The questions you miss are saved on your device so that you can go over them later.

| On a phone | The answer, with its verse |
|---|---|
| ![A question with a box to type the answer in](docs/pictures/phone-question.png) | ![The answer, the quoted verse and a link to it](docs/pictures/phone-answer.png) |

## Playing on separate phones

1. One person taps **Play on separate phones** and **Start a game**, and says whether this device is their own phone or the screen everyone watches.
2. The others point their camera at the QR code, open the link, or type the five-letter code. They give a name (or a team's name) and say which questions they want: kids, mixed or adults.
3. In each round there is one topic, and one question for each level in the game. A round ends when everyone has answered, or when the time is up if you set a limit. Then everyone sees who had what.

![A TV with three questions, one for each level, and the names of the players who have answered](docs/pictures/tv-separate-phones.png)

**Keep the game open on the device that runs it.** It does the work for all the others. Phones that only play can lock or switch apps.

- **If a phone drops out,** it gets back in by itself, with the same place and score, and an answer sent just as the connection died goes out again. A round waits about half a minute for someone who has gone, and then goes on without them.
- **If the page that runs the game is closed or loaded again,** open the site again on that device and tap "Go back to game." The others find it by themselves.
- **People can join late.** The code is under **Players** during the game. Up to 20 phones can play.
- **"Check this device's connection"** says in about ten seconds whether a phone can play from the network it is on.

### How the phones find each other

The game has no server of its own. The device that runs the game keeps the scores, and each phone shows what it sends.

- **Directly, when that works.** [PeerJS](https://peerjs.com/) and its free public server introduce the devices to each other. After that they talk straight to each other over WebRTC, the way video calls do.
- **Through a backup, when it doesn't,** which is common on mobile data and on some school and church Wi-Fi. Then short messages, locked with a key made from the game's code, go through several public [Nostr](https://github.com/nostr-protocol/nips) message boards, which pass them on without keeping them. It is a little slower, and nobody has to choose it.

Both are free services that other people run, with no promise that they are always up. If a phone can't join, putting it on the same Wi-Fi as the device that runs the game is the first thing to try.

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

The site is plain HTML, CSS and JavaScript. It keeps its own copy of the two small libraries that separate phones need, in `site/js/vendor`, and loads them only for that. After the first visit the other two ways to play work with no signal. The site has no accounts, no ads and no tracking, and what it remembers stays on your device.

When `main` changes, GitHub tests the game, plays full games in Chrome, some of them between several browsers, and publishes the `site` folder to GitHub Pages.

## Credits

Kevin Bell made this as a personal project. It isn't an official product of The Church of Jesus Christ of Latter-day Saints.

- The 1840 text comes from [BomDB](https://github.com/wordtreefoundation/bomdb).
- The typefaces are [Marcellus](site/fonts/marcellus-license.txt) and [Atkinson Hyperlegible Next](site/fonts/atkinson-hyperlegible-next-license.txt), both under the SIL Open Font License.
- Playing on separate phones uses [PeerJS](site/js/vendor/peerjs-license.txt) and [noble-secp256k1](site/js/vendor/secp256k1-license.txt), both under the MIT license. The way phones get back in after a break was worked out in [Ten Thousand](https://github.com/bell-kevin/ten-thousand) and [Connect 4](https://github.com/bell-kevin/connect4game).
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
