package com.formpulse.engine

/**
 * Landmarks for one person in one frame (BlazePose, 33 points).
 *
 * points: image coordinates (x, y) per landmark, any consistent unit (pixels).
 * visibility: 0..1 confidence per landmark.
 * world: optional 3D world landmarks (metres, hip-centred); angles from these
 *        are not distorted by camera perspective.
 */
class Pose(
    val points: Array<DoubleArray>,
    val visibility: DoubleArray,
    val world: Array<DoubleArray>? = null,
) {
    fun xy(i: Int): DoubleArray = points[i]
    fun visible(vararg idx: Int, thresh: Double = 0.5) = idx.all { visibility[it] >= thresh }

    companion object {
        const val COUNT = 33
        fun empty() = Pose(Array(COUNT) { DoubleArray(2) }, DoubleArray(COUNT))
    }
}

enum class Side { LEFT, RIGHT }

enum class Joint { SHOULDER, ELBOW, WRIST, HIP, KNEE, ANKLE, FOOT }

object Landmarks {
    const val NOSE = 0
    private val LEFT = mapOf(
        Joint.SHOULDER to 11, Joint.ELBOW to 13, Joint.WRIST to 15, Joint.HIP to 23,
        Joint.KNEE to 25, Joint.ANKLE to 27, Joint.FOOT to 31,
    )
    private val RIGHT = mapOf(
        Joint.SHOULDER to 12, Joint.ELBOW to 14, Joint.WRIST to 16, Joint.HIP to 24,
        Joint.KNEE to 26, Joint.ANKLE to 28, Joint.FOOT to 32,
    )

    fun idx(side: Side, joint: Joint): Int = (if (side == Side.LEFT) LEFT else RIGHT).getValue(joint)

    /** Body skeleton edges for drawing (face points skipped). */
    val SKELETON = listOf(
        11 to 12, 11 to 13, 13 to 15, 12 to 14, 14 to 16,
        11 to 23, 12 to 24, 23 to 24,
        23 to 25, 25 to 27, 27 to 31, 24 to 26, 26 to 28, 28 to 32,
    )

    /** Landmarks drawn as joints (head is drawn separately from the nose/ears). */
    val BODY_JOINTS = listOf(11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28)
}
