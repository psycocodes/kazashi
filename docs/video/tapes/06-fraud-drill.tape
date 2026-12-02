# Kazashi demo video: shot 8 (1:48-2:12, 24 s). Watchtower re-execution (read-only, no --challenge),
# then the PROOF.md section 3 fraud-drill transactions, looked up on chain.
# Run from the repo root:  vhs docs/video/tapes/06-fraud-drill.tape
# Env vars: none. Read-only: no transactions, no repo writes (see setup.sh).
Output docs/video/out/06-fraud-drill.mp4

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
Type "node chain/rollup.mjs watchtower"
Enter
Wait+Screen@30s /batch 2 \[/
Sleep 1.5s
Type "tx $WRONG_BATCH"
Enter
Wait+Screen@15s /height 11165901/
Sleep 2s
Type "fraud $THEIR_CHALLENGE"
Enter
Wait+Screen@15s /qor1v5np/
Sleep 3.5s
Type "fraud $OUR_FRAUD_PROOF"
Enter
Wait+Screen@15s /challenger qor1kt6/
Sleep 6s
