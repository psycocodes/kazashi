# Kazashi demo video: shot 5 (0:42-1:18, 36 s). The six checks from scripts/device-checks.sh, one device, in order.
# FontSize 18 so the longest verdict line (156 chars) fits on one line at 1920 px.
# Run from the repo root:  vhs docs/video/tapes/03-device-checks.tape
# Env vars: none. Read-only: no transactions, no repo writes (see setup.sh).
Output docs/video/out/03-device-checks.mp4

Require bash
Require git
Require node
Require curl
Require jq

Set Shell "bash"
Set FontFamily "GeistMono NF"
Set FontSize 18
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

Sleep 3s
Type "kazashi check demo/kazashios-ota-1.1.bin"
Enter
Wait+Screen@15s /ota-1\.1\.bin as L2/
Sleep 3s
Type "kazashi check demo/kazashios-ota-1.0.bin"
Enter
Wait+Screen@15s /REVOKED/
Sleep 3s
Type "kazashi check demo/kazashios-ota-1.1-tampered.bin"
Enter
Wait+Screen@15s /NOT_IN_LOG/
Sleep 3.5s
Type "kazashi check demo/left-pad-1.3.0.tgz"
Enter
Wait+Screen@15s /tgz as L1/
Sleep 5s
Type "kazashi check demo/left-pad-1.3.1-forged.tgz"
Enter
Wait+Screen@15s /CLASSICAL_AFTER_SUNSET/
Sleep 3.5s
Type "kazashi check demo/fix-1.2.bin"
Enter
Wait+Screen@15s /fix-1\.2\.bin as L2/
Sleep 4s
