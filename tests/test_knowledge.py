from backend.knowledge import retrieve_runbooks


def test_deployment_incident_retrieves_deployment_runbook():
    results = retrieve_runbooks("checkout returns HTTP 500 after latest deployment")
    assert results
    assert results[0]["id"] == "RB-001"
    assert 0 < results[0]["score"] <= 1


def test_empty_query_returns_no_documents():
    assert retrieve_runbooks("   ") == []
