# Kazashi demo video: shot 7 (1:34-1:48, 14 s). RDK settlement receipt for batch 2, 6 checks against live chain state.
# Runs in a copy of chain/ ($STAGE) because the command rewrites chain/receipt-2.json.
# Run from the repo root:  vhs docs/video/tapes/05-receipt.tape
# Env vars: none. Read-only: no transactions, no repo writes (see setup.sh).
Output docs/video/out/05-receipt.mp4

Require bash
Require git
Require node
Require curl
Require jq

Set Shell "bash"
Set FontFamily "GeistMono NF"
Set FontSize 20
Set LineHeight 1.4
Set Width 1920
Set Height 1080
Set Padding 72
Set Framerate 30
Set TypingSpeed 40ms
Set CursorBlink false
Set Theme {"name":"Kazashi","background":"#0B0B0D","foreground":"#E7E7EA","cursor":"#E7E7EA","selection":"#2A2A33","black":"#0B0B0D","red":"#F2777A","green":"#8FD6A0","yellow":"#E8C77A","blue":"#8AB4F8","magenta":"#B69CFF","cyan":"#7FD4D4","white":"#E7E7EA","brightBlack":"#6B6B75","brightRed":"#F2777A","brightGreen":"#8FD6A0","brightYellow":"#E8C77A","brightBlue":"#8AB4F8","brightMagenta":"#B69CFF","brightCyan":"#7FD4D4","brightWhite":"#FFFFFF"}

Hide
Type `source docs/video/tapes/setup.sh && cd $STAGE && clear`
Enter
Sleep 8s
Show

Sleep 1s
Type "node chain/rollup.mjs receipt 2"
Sleep 400ms
Enter
Wait+Screen@30s /chainBinding/
Sleep 8s
