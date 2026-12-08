import CustomError from '../../common/domain/error/customError'

// The program or the project requested by the opportunity does not exist: a client error, not a server failure
export default class OpportunityObjectNotFoundError extends CustomError {}
