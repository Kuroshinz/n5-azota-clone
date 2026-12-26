# Classroom QA — synchronize newest verified sharing runtime
- Previous classroom sync bcec763: classroom run 51911205411 succeeded (499 regular + 36 classroom PG, 4 desktop/mobile); core 51911205467 still running at sync.
- Gradebook refresh branch 4abc73e: classroom run 51911405968 succeeded (499 regular + 36 classroom PG, 4 desktop/mobile); core 51911405955 still running at sync. Both retained as references.
- Main 41acf7e: local QR clipboard/privacy, gate 51910582095 succeeded (483 + 81 Vitest, 116 browser); Vercel success. Main 3fdcd83: share actor/revision revalidation, gate 51911113207 succeeded (491 + 81 Vitest, 118 browser); no submission writes.
- Sync exact runtime, including the independent QR decoder in CI only and both share regression scripts. Fresh combined core + classroom gate required, no production schema/config/secrets or classroom activation. Prior classroom SQL remains QA only.
