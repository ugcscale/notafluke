# Renders docs/demo.gif with VHS (https://github.com/charmbracelet/vhs).
# CI: the "demo gif" workflow. Locally: vhs demo.tape (needs a built CLI: npm run build).
Output docs/demo.gif
Set Shell bash
Set FontSize 15
Set Width 1200
Set Height 720
Set Theme "GitHub Dark"
Set TypingSpeed 40ms

Type "notafluke demo"
Sleep 400ms
Enter
Sleep 4s
Type "notafluke explain --demo green_screen.curiosity_gap"
Sleep 400ms
Enter
Sleep 4s
