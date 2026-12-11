-- Por que um comando falhou ou ficou sem confirmação. O motor já sabia (ia só
-- para o log do contêiner, que quem usa o painel não tem como abrir).
-- Comandos anteriores a esta versão ficam com NULL.
ALTER TABLE outbound_commands ADD COLUMN failure_reason TEXT;
