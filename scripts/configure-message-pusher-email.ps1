[CmdletBinding()]
param(
    [string]$BaseUrl = 'http://127.0.0.1:3010',
    [string]$Username = 'root',
    [string]$Password = '123456',
    [string]$ReceiverEmail = '3630729140@qq.com',
    [string]$SmtpServer,
    [int]$SmtpPort = 587,
    [string]$SmtpAccount,
    [string]$SmtpToken
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($SmtpServer) -or [string]::IsNullOrWhiteSpace($SmtpAccount) -or [string]::IsNullOrWhiteSpace($SmtpToken)) {
    throw 'SMTPServer, SmtpAccount and SmtpToken are required.'
}

$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$loginBody = @{
    username = $Username
    password = $Password
} | ConvertTo-Json

Invoke-WebRequest -Uri "$BaseUrl/api/user/login" `
    -Method POST `
    -ContentType 'application/json' `
    -Body $loginBody `
    -WebSession $session `
    -UseBasicParsing | Out-Null

$options = @(
    @{ Key = 'SMTPServer'; Value = $SmtpServer },
    @{ Key = 'SMTPPort'; Value = "$SmtpPort" },
    @{ Key = 'SMTPAccount'; Value = $SmtpAccount },
    @{ Key = 'SMTPToken'; Value = $SmtpToken }
)

foreach ($option in $options) {
    Invoke-WebRequest -Uri "$BaseUrl/api/option/" `
        -Method PUT `
        -ContentType 'application/json' `
        -Body ($option | ConvertTo-Json) `
        -WebSession $session `
        -UseBasicParsing | Out-Null
}

sqlite3 "D:\edge downlode\Auction-System-main\message-pusher-master\message-pusher.db" `
    "update users set email='$ReceiverEmail' where username='$Username';
     insert or ignore into channels (type,user_id,name,description,status,secret,app_id,account_id,url,other,created_time)
     values ('email',1,'email','system created',1,'','','','', '', strftime('%s','now'));"

$token = ((Invoke-WebRequest -Uri "$BaseUrl/api/user/token" -WebSession $session -UseBasicParsing).Content | ConvertFrom-Json).data

$payload = @{
    title = 'Auction Alert Test'
    description = 'message-pusher email connectivity probe'
    content = 'message-pusher email connectivity probe'
    token = $token
    channel = 'email'
} | ConvertTo-Json

$response = Invoke-WebRequest -Uri "$BaseUrl/push/$Username" `
    -Method POST `
    -ContentType 'application/json' `
    -Body $payload `
    -UseBasicParsing

Write-Host $response.Content
