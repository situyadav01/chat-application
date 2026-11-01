import ConnectionRequest from '../models/ConnectionRequest.js'
import User from '../models/User.js'

export async function getAcceptedConnection(userId, connectionId) {
  return ConnectionRequest.findOne({
    _id: connectionId,
    status: 'accepted',
    $or: [{ sender: userId }, { recipient: userId }],
  })
}

export function otherUserId(connection, userId) {
  return connection.sender.equals(userId) ? connection.recipient : connection.sender
}

export async function getBlockStatus(firstUserId, secondUserId) {
  const users = await User.find({ _id: { $in: [firstUserId, secondUserId] } }).select('_id blockedUsers')
  const firstUser = users.find((user) => user._id.equals(firstUserId))
  const secondUser = users.find((user) => user._id.equals(secondUserId))

  return {
    blockedByFirst: Boolean(firstUser?.blockedUsers.some((id) => id.equals(secondUserId))),
    blockedBySecond: Boolean(secondUser?.blockedUsers.some((id) => id.equals(firstUserId))),
  }
}

export async function usersAreBlocked(firstUserId, secondUserId) {
  const status = await getBlockStatus(firstUserId, secondUserId)
  return status.blockedByFirst || status.blockedBySecond
}
