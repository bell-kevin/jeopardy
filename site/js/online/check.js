// A check people can run before a game: can this device play on separate devices from the network
// it is on? None of it needs a second device. It started out in Ten Thousand
// (https://github.com/bell-kevin/ten-thousand).

import { board } from './board.js';
import { ADDRESS_SERVERS, reachesServer } from './line.js';
import { newToken } from './messages.js';

/** Whether an address server tells this device its public address, which the direct way needs. */
async function showsAddress(wait) {
  if (typeof RTCPeerConnection === 'undefined') return false;
  const connection = new RTCPeerConnection({ iceServers: ADDRESS_SERVERS });
  try {
    return await new Promise((resolve) => {
      setTimeout(() => resolve(false), wait);
      connection.onicecandidate = ({ candidate }) => { if (candidate && / typ srflx/.test(candidate.candidate)) resolve(true); };
      connection.createDataChannel('check');
      connection.createOffer().then((offer) => connection.setLocalDescription(offer)).catch(() => resolve(false));
    });
  } finally {
    connection.close();
  }
}

/** Whether a message gets through the backup, tried between two ends on this page. */
function backupWorks(wait) {
  return new Promise((resolve) => {
    const ends = [];
    const finish = (works) => {
      clearTimeout(timer);
      ends.forEach((end) => end.stop());
      resolve(works);
    };
    const timer = setTimeout(() => finish(false), wait);
    const code = `CHECK${newToken()}`;
    const quiet = { open() {}, message() {}, drop() {}, greet() {} };
    const hello = (link) => link.send({ t: 'leave' });
    ends.push(board(code, true, { ...quiet, message: () => finish(true) }));
    ends.push(board(code, false, { ...quiet, open: hello, greet: hello }));
  });
}

/** Runs the checks side by side. It takes up to about ten seconds. */
export async function checkConnection() {
  const [server, address, backup] = await Promise.all([reachesServer(9000), showsAddress(6000), backupWorks(10_000)]);
  return { direct: server && address, backup };
}
