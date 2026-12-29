import fs from "node:fs";
// relay.mjs out <unixsock> <host:port>   (outside: unix socket -> tcp)
// relay.mjs in <port> <unixsock>         (inside netns: tcp 127.0.0.1:port -> unix socket)
import net from "node:net";

const [mode, a, b] = process.argv.slice(2);

const pipe = (c, target) => {
  const u = net.connect(target);
  c.pipe(u).pipe(c);

  const end = () => {
    c.destroy();
    u.destroy();
  };

  c.on("error", end);
  u.on("error", end);
};

if (mode === "out") {
  fs.rmSync(a, { force: true });
  const [h, p] = b.split(":");
  net.createServer((c) => pipe(c, { host: h, port: Number(p) })).listen(a);
} else {
  net.createServer((c) => pipe(c, { path: b })).listen(Number(a), "127.0.0.1");
}
