' Lanceur Windows de la demo, sans fenetre de console (fichier en ASCII : WSH lit l ANSI).
' Le serveur tourne cache tant que la page est ouverte : fermer son onglet l arrete environ 90 secondes plus tard.
' Un second lancement rouvre la page. Le port n est ecrit qu ici : il est passe au serveur et sert a ouvrir la page.
Option Explicit
Dim fso, sh, racine, port, cible, reponse, debut, ecoule
' Secondes accordees au serveur avant de renoncer. Le compte se fait sur l horloge : sous Windows,
' une connexion refusee met deja pres de deux secondes a echouer.
Const PATIENCE = 15

port = "4173"
cible = "http://127.0.0.1:" & port & "/"
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
racine = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
sh.CurrentDirectory = racine

' Sans node dans le PATH, le lancement echouerait sans rien dire : on le verifie une fois pour nommer la cause.
If sh.Run("cmd /c node -v", 0, True) <> 0 Then
  Dire "Node.js est introuvable : installe-le depuis https://nodejs.org, puis relance Waferscape."
  WScript.Quit 1
End If
sh.Run "node """ & racine & "\bin\waferscape.js"" --demo --no-open --arret-seul --port " & port, 0, False

' On n ouvre le navigateur que quand Waferscape repond : ouvert plus tot, il affiche une connexion refusee.
debut = Timer
Do
  reponse = Ecoute(cible)
  ecoule = Timer - debut
  If ecoule < 0 Then ecoule = ecoule + 86400
  If reponse <> 0 Or ecoule >= PATIENCE Then Exit Do
  WScript.Sleep 100
Loop
If reponse = 2 Then sh.Run cible, 1, False : WScript.Quit 0

If reponse = 1 Then
  Dire "Le port " & port & " est occupe par un autre programme." & vbLf & "Ferme ce programme, puis relance Waferscape."
Else
  Dire "Waferscape n a pas demarre en 15 secondes sur le port " & port & "." & vbLf & "Pour voir la cause, tape dans un terminal : node bin\waferscape.js --demo --port " & port
End If
WScript.Quit 1

' 0 : rien ne repond ; 1 : un autre programme ; 2 : Waferscape (sa reponse a /api/model annonce son format).
Function Ecoute(ou)
  Dim http
  Ecoute = 0
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 1000, 1000, 1000, 1000
  http.open "GET", ou & "api/model", False
  http.setRequestHeader "x-waferscape-sonde", "1"
  http.send
  If Err.Number <> 0 Then On Error GoTo 0 : Exit Function
  On Error GoTo 0
  Ecoute = 1
  If InStr(http.responseText, """format"":""waferscape/") > 0 Then Ecoute = 2
End Function

Sub Dire(texte)
  MsgBox texte, vbExclamation, "Waferscape"
End Sub
