-- La función del disparador no debe exponerse por la API (el disparador sigue funcionando)
revoke execute on function asignar_consecutivo() from public, anon, authenticated;
