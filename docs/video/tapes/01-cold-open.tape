# Kazashi demo video: shots 1-2 (0:00-0:16, 16 s). The forged package, then the refusal.
# Run from the repo root:  vhs docs/video/tapes/01-cold-open.tape
# Env vars: none. Read-only: no transactions, no repo writes (see setup.sh).
Output docs/video/out/01-cold-open.mp4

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
Type `source docs/video/tapes/setup.sh && clear`
Enter
Sleep 8s
Show

Sleep 1s
Type "cat demo/left-pad-1.3.1-forged.tgz"
Sleep 400ms
Enter
Sleep 7s
Type "kazashi check demo/left-pad-1.3.1-forged.tgz"
Sleep 400ms
Enter
Wait+Screen@15s /CLASSICAL_AFTER_SUNSET/
Sleep 4s
