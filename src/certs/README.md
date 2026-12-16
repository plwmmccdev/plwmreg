# Supabase database trust anchor

`supabase-root.crt` is the public Supabase Root 2021 CA certificate. The copy was retrieved from a [public mirror](https://github.com/mustafa-kara/project_auth/blob/main/admin/certs/supabase-prod-ca-2021.crt) after the old public Supabase download URL returned 404. Its SHA-256 fingerprint is `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`.

A TLS connection to the project pooler was verified with hostname validation enabled before the runtime was configured. For future certificate rotation, obtain the new root from the authenticated Supabase Database Settings page and verify it against the provider's published guidance.
