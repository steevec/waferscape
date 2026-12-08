' Lanceur Windows de la demo, sans fenetre de console (fichier en ASCII : WSH lit l ANSI).
' Le serveur tourne cache sur le port 4173 ; un second lancement rouvre la page.
Option Explicit
Dim fso, sh, racine
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
racine = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
sh.CurrentDirectory = racine
sh.Run "node """ & racine & "\bin\waferscape.js"" --demo --no-open", 0, False
WScript.Sleep 1500
sh.Run "http://127.0.0.1:4173/", 1, False
