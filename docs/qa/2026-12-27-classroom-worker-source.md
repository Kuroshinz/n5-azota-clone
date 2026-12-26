# Classroom QA synchronization: worker and manual source boundaries

Based on classroom QA cd9e91288a41ef87671b61c2459195c175594ee8, synchronize the Word/PDF worker and source-size changes from core candidate 49cf338749daeea40da3f050093772b22c2339d2.
Run both workflows independently: TypeScript, unit and isolated PostgreSQL verification, production build, and desktop/mobile localhost regression. Classroom schema remains disposable and branch-only; never deploy this branch or run its schema against production.
