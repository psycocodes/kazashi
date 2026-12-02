# Kazashi demo video: shot 9 (2:12-2:28, 16 s). KazashiSwitch on the QoreChain EVM: status, then a fake claim.
# claim-test is an eth_call (staticCall): it sends no transaction. switch.mjs needs DEPLOYER_KEY to build a
# wallet, so the hidden step makes a throwaway random key that lives only in this shell. Never use a real key here.
# Run from the repo root:  vhs docs/video/tapes/07-qday-switch.tape
# Env vars: none. Read-only: no transactions, no repo writes (see setup.sh).
Output docs/video/out/07-qday-switch.mp4

Require bash
Require git
Require node
Require curl
Require openssl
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
Type `source docs/video/tapes/setup.sh && cd $STAGE && export DEPLOYER_KEY=0x$(openssl rand -hex 32) && clear`
Enter
Sleep 8s
Show

Sleep 1s
Type "node chain/switch.mjs status"
Enter
Wait+Screen@30s /sunset: false/
Sleep 3s
Type "node chain/switch.mjs claim-test"
Enter
Wait+Screen@30s /not a break/
Sleep 5s
