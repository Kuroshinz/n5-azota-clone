// Runs in Vitest workers before test modules load. Never print connection strings.
import { assertTestDatabaseEnvironment } from '../qa/testDbGuard';
assertTestDatabaseEnvironment(process.env);
