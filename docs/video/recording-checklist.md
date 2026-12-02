# Recording checklist

The target is `docs/video/kazashi-demo.mp4`: 2:53 long, 1920×1080, 30 fps, captions burned in.
- Shot timings: [`script.md`](script.md).
- Run everything from the **repo root** unless a step says otherwise.
- Nothing here sends a transaction or writes outside `docs/video/`.

## 0. Prepare (5 min)

1. **Tools (Arch).**

   ```sh
   sudo pacman -S --needed ffmpeg ttyd jq go chromium
   go install github.com/charmbracelet/vhs@latest     # or: yay -S vhs-bin
   export PATH="$HOME/go/bin:$PATH"; vhs --version
   ```

2. **Font.** The tapes use `GeistMono NF`, which is already installed here; `fc-list | grep -i geistmono` lists it.
   - If it is missing, install `otf-geist-mono-nerd`.
   - Or change `Set FontFamily` in every tape to `"JetBrains Mono"` (`ttf-jetbrains-mono`).
   - VHS quietly falls back to another font if the name does not match, so check the first clip.
3. **Binary and node deps.**
   ```sh
   cargo build --release -p kazashi-cli && (cd chain && npm ci)
   ```
4. **Smoke test.** This must print `REVOKED`. It is read-only.
   ```sh
   bash -c 'source docs/video/tapes/setup.sh && kazashi check demo/kazashios-ota-1.0.bin'
   ```
5. **Output folder.**
   ```sh
   mkdir -p docs/video/out
   ```

## 1. Terminal clips (VHS, about 5 min)

```sh
for t in 01-cold-open 03-device-checks 05-receipt 06-fraud-drill 07-qday-switch 08-withdrawal; do
  vhs docs/video/tapes/$t.tape || echo "FAILED: $t"
done
```

- **Env vars:** none needed.
  - `07-qday-switch` makes a throwaway random `DEPLOYER_KEY` inside its hidden shell. `claim-test` and `status` are read-only `eth_call`s.
  - Do **not** export the real deployer key for these tapes.
- **What the tapes do:**
  - Each one sources [`tapes/setup.sh`](tapes/setup.sh) in a hidden step.
  - That gives a scratch device (`KAZASHI_HOME` in `mktemp`) and a scratch copy of `chain/` (`receipt` rewrites `chain/receipt-2.json`).
  - It also defines the read-only `tx` and `fraud` lookups, which fetch PROOF.md's hashes from `api-testnet.qore.host`.
- **Play each clip once** (`mpv docs/video/out/<name>.mp4`) and check three things:
  - the font is Geist Mono;
  - no line wraps;
  - the result appears.
- **If a network clip is longer than its slot:** the trim in §4 cuts the end. Shorten the final `Sleep` if the end matters.

## 2. Website clips (screen recording, about 10 min)

**Setup:**
- Use Chromium in **dark mode**, with a window exactly 1920×1080.
  - Run `chromium --window-size=1920,1080 --force-dark-mode`.
  - Hide bookmarks with Ctrl+Shift+B.
  - Use 100% zoom.
  - Keep the cursor slow and still between moves.
- Record with OBS: Screen Capture, 1920×1080, 30 fps, MP4.
  - Or on Wayland: `wf-recorder -g "$(slurp)" -f docs/video/out/<name>.mp4`.
- Pages: **landing** https://kazashi.vercel.app, **explorer** https://kazashi.vercel.app/explorer, **docs** https://kazashi.vercel.app/docs.
- Before recording, open the explorer once and check that it shows:
  - the log;
  - the file check;
  - the transactions.

| Clip | Length | What to do |
|---|---|---|
| `out/02-web-intro.mp4` | 26 s | 1. Open https://kazashi.vercel.app (landing). Hold the hero still for 8 s.<br>2. Scroll down slowly once, over about 4 s.<br>3. At about 14 s, click through to the **explorer**.<br>4. Scroll to the **log**: the list of packs and tx hashes.<br>5. Rest the cursor on one release pack (acme) until the end. |
| `out/04-web-check.mp4` | 16 s | 1. Explorer, **file check** section, in view from the start.<br>2. At about 3 s, drag `demo/kazashios-ota-1.1.bin` from a file manager onto the drop zone.<br>3. The glyph draws and says it matches the log entry. Hold until about 11 s.<br>4. Drop `demo/kazashios-ota-1.1-tampered.bin`: a different glyph and "not in the log". Hold to the end.<br>If dragging is clumsy, click the drop zone and pick the file. |
| `out/09-web-close.mp4` | 13 s | Landing page hero, with the address bar `kazashi.vercel.app` visible. Do not move for 13 s. |

## 3. Voice-over (about 10 min)

1. Assemble the silent cut first (§4, steps a and b).
2. Watch it with the narration captions on:
   ```sh
   mpv --sub-file=docs/video/captions.srt docs/video/norm/silent.mp4
   ```
3. Read each line as its caption appears. Record in one take:
   - Audacity, exported as `docs/video/voice.wav`, 48 kHz mono;
   - or `ffmpeg -f pulse -i default -ac 1 -ar 48000 docs/video/voice.wav`, started in sync with the player.
4. Trim the leading silence so that "One day" starts at 0:00.5.

## 4. Assemble with ffmpeg (about 5 min)

```sh
cd docs/video && mkdir -p norm
# a) normalise every clip: 1920x1080, 30 fps, yuv420p, exact length (a short clip holds its last frame)
while read -r name dur; do
  ffmpeg -nostdin -y -loglevel error -i "out/$name.mp4" -an \
    -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0B0B0D,fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration=$dur" \
    -t "$dur" -c:v libx264 -preset medium -crf 18 "norm/$name.mp4" || echo "FAILED: $name"
done <<'EOF'
01-cold-open 16
02-web-intro 26
03-device-checks 36
04-web-check 16
05-receipt 14
06-fraud-drill 24
07-qday-switch 16
08-withdrawal 12
09-web-close 13
EOF
# b) concatenate (paths in list.txt are relative to norm/)
(cd norm && printf "file '%s'\n" 0*.mp4 > list.txt) && ffmpeg -y -loglevel error -f concat -safe 0 -i norm/list.txt -c copy norm/silent.mp4
# c) add the voice and burn in labels (top right) and narration captions (bottom)
ffmpeg -y -i norm/silent.mp4 -i voice.wav \
  -vf "subtitles=labels.srt:force_style='FontName=GeistMono NF,FontSize=7,PrimaryColour=&H00A8A8AE,Alignment=7,MarginR=40,MarginV=8,BorderStyle=1,Outline=0,Shadow=0',subtitles=captions.srt:force_style='FontName=GeistMono NF,FontSize=10,PrimaryColour=&H00EAEAEA,Alignment=2,MarginV=30,BorderStyle=1,Outline=0,Shadow=0'" \
  -map 0:v -map 1:a -af apad -shortest -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k \
  kazashi-demo.mp4
ffprobe -v error -show_entries format=duration -of csv=p=0 kazashi-demo.mp4   # must be <= 180
```

- If a website clip starts with dead air, cut the start by adding `-ss 1.5` before its `-i` in step a.
- `force_style` takes SSA alignment values: 7 is top right and 2 is bottom centre.

**Last steps:**
1. Watch the whole video once.
2. Upload it to YouTube as **Unlisted**.
3. Paste the link into the README's `**Video:**` line and into the submission form.

## 5. Before you finish

- Run `git status --short`. It must list only `docs/video/` (the `out/`, `norm/` and `*.mp4` files are gitignored).
- If `chain/receipt-2.json` shows as changed, you ran `receipt` outside the tape. Restore it with `git checkout -- chain/receipt-2.json`.

## Fallback plan (if something fails on camera)

1. **The VHS font or theme fails to parse.** Delete the `Set Theme` line, or use `Set Theme "Builtin Dark"`. Then re-run.
2. **No vhs at all.** Use `asciinema rec` plus `agg --font-family "GeistMono NF" --font-size 20`. Or screen-record a fullscreen terminal (Ghostty or Kitty, 20 px Geist Mono), typing the same commands after `source docs/video/tapes/setup.sh`.
3. **The testnet REST or EVM RPC is slow.** Raise the `Wait+Screen@…` timeout to 60s, re-run that tape, and trim in step a.
4. **The testnet is down.** `tx`/`fraud` cannot load. Instead, record the explorer's transactions list and open the PROOF.md links in a browser tab. Say "recorded on testnet" and keep the shot.
5. **`receipt 2` fails.** Show `jq '.verification' chain/receipt-2.json`. It is the receipt saved from the live run: `valid: true`, 6/6 checks. Change the narration to "This receipt, verified against chain state, …".
6. **`claim-test` fails on RPC.** Show the `not a break` revert in `contracts/KazashiSwitch.sol` and the PROOF.md §4 deploy tx. Drop the word "live" from that line.
7. **The live site is mid-deploy or broken.** Run the Next.js site locally:
   ```sh
   (cd web && npm ci && npm run build && npm start)    # http://localhost:3000
   ```
   Then use `localhost:3000` (landing) and `localhost:3000/explorer`. The close label still shows the real URLs.
8. **The file drop does not show a match.** Run `sha256sum demo/kazashios-ota-1.1.bin` in the terminal and show the same hash in the explorer's log entry.
9. **The cut runs over 2:55.** In step a, shorten clip 02 to 22 s and clip 06 to 22 s. Then drop caption 6 ("Everything you'll see…") and move the later cues back to match.
10. **The voice take drifts.** Record per shot instead, one file per clip. Mux each into its normalised clip with `-af apad -shortest` before the concat step.
