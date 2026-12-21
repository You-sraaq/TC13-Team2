"""Interactive terminal entry point: python -m python_app.main."""

from __future__ import annotations

import asyncio
import json

from .agent.handoff import to_rag_jd_payload
from .agent.providers import create_provider
from .config.env import load_env
from .database.factory import open_repositories
from .service import ManagerRequirementsService


async def run_chat() -> None:
    env = load_env()
    connection, req_repo, msg_repo, db_backend = open_repositories(env)
    provider = create_provider(env)
    service = ManagerRequirementsService(
        provider=provider,
        requests=req_repo,
        messages=msg_repo,
        max_turns_per_request=env.max_turns_per_request,
        max_tokens_per_request=env.max_tokens_per_request,
        checkpointer=getattr(connection, "checkpointer", None),
    )
    print(f"DOXA Manager Requirements Chatbot ({provider.name} | db={db_backend})")
    print("Entrez votre besoin de recrutement. Tapez /quit pour quitter.\n")
    first_message = input("Manager > ").strip()
    if first_message.lower() == "/quit":
        connection.close()
        return
    if first_message.startswith("/resume "):
        request_id = first_message.removeprefix("/resume ").strip()
        request = service.get_request(request_id)
        if request is None:
            print("Session introuvable.")
            connection.close()
            return
        history = service.get_messages(request_id)
        last_reply = next((item.content for item in reversed(history) if item.role == "assistant"), "Aucun message précédent.")
        print(f"\nAssistant > {last_reply}\n[statut: {request.status}]\n")
    else:
        session = await service.create_session(owner_id="manager-cli", initial_message=first_message or None)
        request_id = session.request.id
        print(f"\nAssistant > {session.reply}\n[statut: {session.request.status}]\n")
    while True:
        message = input("Manager > ").strip()
        if message.lower() == "/quit":
            print(f"Conversation sauvegardée : {request_id}")
            break
        if not message:
            continue
        result = await service.send_message(request_id=request_id, actor_id="manager-cli", message=message)
        print(f"\nAssistant > {result.reply}\n[statut: {result.request.status}]\n")
        if result.request.status == "ready_for_drh":
            if result.request.final_sheet is not None:
                print("=== Fiche Finale (ready_for_drh) ===")
                print(result.request.final_sheet.model_dump_json(by_alias=True, indent=2))
                print("\n=== Stage 3/6 RAG Handoff Payload ===")
                print(json.dumps(to_rag_jd_payload(result.request.final_sheet), ensure_ascii=False, indent=2))
            break
    connection.close()


def main() -> None:
    try:
        asyncio.run(run_chat())
    except (KeyboardInterrupt, EOFError):
        print("\nConversation interrompue; les informations déjà enregistrées sont conservées.")


if __name__ == "__main__":
    main()

