# Aba Grupos

A lista fica em `public/data/grupos.json`. O site lê esse arquivo direto do GitHub
(branch `main`, cache de ~5 minutos), então **editar o arquivo e fazer commit na `main` já atualiza o site, sem deploy**.
(Se o GitHub estiver inacessível, o site usa a cópia que foi publicada no último deploy.)

## Adicionar um grupo
Inclua um objeto em `grupos`:

```json
{
  "id": "medicina-ufmg",
  "nome": "Medicina UFMG",
  "descricao": "Opcional, até 220 caracteres.",
  "categoria": "Acadêmico",
  "plataforma": "WhatsApp",
  "url": "https://chat.whatsapp.com/CODIGO"
}
```

- `nome` e `url` (https) são obrigatórios. `id` evita duplicatas (letras minúsculas, números e hífen).
- `categoria`: texto livre; os filtros da página são criados a partir das categorias existentes.
- `plataforma` é opcional; sem ele o site detecta (WhatsApp, Telegram, Discord, Instagram...).
- Atualize `atualizadoEm` se quiser.

## Remover um grupo
Apague o objeto, ou mantenha-o e coloque `"ativo": false`.

## Segurança
Entradas com link inválido (não https, com usuário/senha etc.) ou duplicadas são ignoradas uma a uma;
um erro de digitação não derruba a lista. O teste `tests/grupos.test.mjs` (rodado no CI) confere o arquivo.
