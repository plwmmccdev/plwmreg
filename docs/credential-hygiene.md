# Credential hygiene

Credentials pasted into a chat should be treated as exposed. Rotate the affected passwords, personal access tokens and API keys through their respective account dashboards. Review usage and revoke old credentials. Use provider-managed secret settings for replacements. Never commit credentials, place them in examples or include them in logs.

The local GitHub CLI may be signed into a different identity than the connected GitHub account. Verify the intended identity and private repository before pushing. The local test-access flag must be disabled for hosted environments.
