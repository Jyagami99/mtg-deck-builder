# Card Recognition Service

Serviço Python independente responsável pelo reconhecimento de cartas de Magic: The Gathering.

## Responsabilidades previstas

- Receber imagens ou amostras de frames enviadas pelo cliente.
- Detectar a região de uma ou mais cartas.
- Pré-processar recortes (perspectiva, escala e iluminação).
- Extrair texto com OCR.
- Retornar candidatos de identificação e indicadores de confiança.
- Permitir que a API principal consulte o serviço por HTTP.

## Estratégia para vídeo em tempo real

O navegador mantém a captura contínua via MediaDevices API. O cliente seleciona frames em uma frequência controlada e envia amostras ao serviço. Não planejamos enfileirar cada frame.

A primeira versão terá endpoint HTTP para análise de imagem. Após validar o pipeline de detecção e OCR, será avaliado um canal WebSocket para sessões de reconhecimento contínuo.

## Desenvolvimento local

Requer Python 3.11 ou superior.

```bash
cd services/card-recognition
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux/macOS:
source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Documentação interativa: http://localhost:8000/docs

## Limites da primeira versão

A API inicial oferece health check e contrato de análise ainda não implementado. O reconhecimento real será desenvolvido em etapas, começando pela validação de entrada e detecção de região da carta.
