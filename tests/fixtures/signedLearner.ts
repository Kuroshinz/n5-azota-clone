import {authService} from '../../src/server/authService';
export function learnerHeaders(){
  return {Authorization:'Bearer '+authService.createToken({userId:'fixture-learner',role:'USER',fullName:'QA Learner'})};
}
